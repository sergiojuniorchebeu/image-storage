<?php

namespace Tests\Feature;

use App\Models\AuthOtpCode;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class AuthHardeningTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $key;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();

        $owner = User::factory()->create();
        $this->project = $owner->projects()->create(['name' => 'Test', 'plan' => 'free', 'storage_quota_bytes' => 1024]);
        $this->project->services()->where('service', 'auth')->update(['enabled_at' => now()]);
        $this->project->forceFill(['allowed_origins' => ['https://app.example.com']])->save();
        $this->key = $this->project->issueApiKey('public', 'Default public key');
    }

    private function api(): static
    {
        return $this->withHeaders(['X-Project-Key' => $this->key]);
    }

    public function test_sessions_expire_and_can_be_refreshed(): void
    {
        $user = $this->project->authUsers()->create(['email' => 'ada@example.com', 'password' => 'secret-pass']);
        $this->project->authProvider('email_password')->fill(['settings' => ['require_email_verification' => false]])->save();

        $login = $this->api()->postJson('/api/v1/auth/login', ['email' => 'ada@example.com', 'password' => 'secret-pass'])
            ->assertOk()->assertJsonStructure(['data' => ['access_token', 'expires_at']])->json('data');

        $fresh = $this->api()->withToken($login['access_token'])->postJson('/api/v1/auth/refresh')->assertOk()->json('data.access_token');
        $this->assertNotSame($login['access_token'], $fresh);

        $this->app['auth']->forgetGuards();
        $this->api()->withToken($login['access_token'])->getJson('/api/v1/auth/me')->assertUnauthorized();
        $this->api()->withToken($fresh)->getJson('/api/v1/auth/me')->assertOk();

        $this->travel(31)->days();
        $this->api()->withToken($fresh)->getJson('/api/v1/auth/me')->assertUnauthorized()->assertJsonPath('code', 'invalid_session');
        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_codes_per_address_are_capped_whatever_the_ip(): void
    {
        foreach (range(1, 5) as $i) {
            $this->api()->postJson('/api/v1/auth/otp/request', ['email' => 'ada@example.com'])->assertOk();
            $this->travel(2)->minutes();
        }

        $this->api()->postJson('/api/v1/auth/otp/request', ['email' => 'ada@example.com'])->assertStatus(429);
        $this->api()->postJson('/api/v1/auth/otp/request', ['email' => 'other@example.com'])->assertOk();
    }

    public function test_too_many_wrong_codes_lock_the_address_even_for_the_right_code(): void
    {
        $this->api()->postJson('/api/v1/auth/otp/request', ['email' => 'ada@example.com'])->assertOk();

        foreach (range(1, 10) as $i) {
            if ($i % 5 === 0) {
                // A fresh code every 5 failures, as an attacker would do.
                $this->travel(2)->minutes();
                $this->api()->postJson('/api/v1/auth/otp/request', ['email' => 'ada@example.com']);
            }
            $this->api()->postJson('/api/v1/auth/otp/verify', ['email' => 'ada@example.com', 'code' => '000000'])->assertStatus(422);
        }

        AuthOtpCode::query()->latest('id')->firstOrFail()->forceFill(['code_hash' => Hash::make('123456'), 'attempts' => 0])->save();
        $this->api()->postJson('/api/v1/auth/otp/verify', ['email' => 'ada@example.com', 'code' => '123456'])
            ->assertStatus(422)->assertJsonPath('message', 'Trop de codes erronés. Cette adresse est bloquée pendant une heure.');
    }

    public function test_emails_are_case_insensitive_everywhere(): void
    {
        $this->project->authProvider('email_password')->fill(['settings' => ['require_email_verification' => false]])->save();

        $this->api()->postJson('/api/v1/auth/signup', ['email' => '  Ada@Example.COM ', 'password' => 'secret-pass'])->assertCreated();
        $this->assertDatabaseHas('project_auth_users', ['email' => 'ada@example.com']);

        $this->api()->postJson('/api/v1/auth/login', ['email' => 'ADA@example.com', 'password' => 'secret-pass'])->assertOk();
        $this->api()->postJson('/api/v1/auth/signup', ['email' => 'ada@EXAMPLE.com', 'password' => 'secret-pass'])
            ->assertStatus(422)->assertJsonPath('code', 'email_taken');
    }

    public function test_browser_origins_must_be_declared_by_the_project(): void
    {
        $this->call('OPTIONS', '/api/v1/auth/login', [], [], [], [
            'HTTP_ORIGIN' => 'https://anything.example',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
        ])->assertNoContent()->assertHeader('Access-Control-Allow-Origin', 'https://anything.example');

        $this->api()->withHeaders(['Origin' => 'https://app.example.com'])
            ->postJson('/api/v1/auth/otp/request', ['email' => 'ada@example.com'])
            ->assertOk()->assertHeader('Access-Control-Allow-Origin', 'https://app.example.com');

        $this->api()->withHeaders(['Origin' => 'https://evil.example'])
            ->postJson('/api/v1/auth/otp/request', ['email' => 'ada@example.com'])
            ->assertForbidden()->assertJsonPath('code', 'origin_not_allowed')
            ->assertHeaderMissing('Access-Control-Allow-Origin');

        // Native apps send no Origin.
        $this->flushHeaders();
        $this->api()->postJson('/api/v1/auth/otp/request', ['email' => 'bob@example.com'])->assertOk();
    }

    public function test_the_legacy_user_route_is_gone(): void
    {
        $this->getJson('/api/user')->assertNotFound();
    }
}
