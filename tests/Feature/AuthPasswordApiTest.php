<?php

namespace Tests\Feature;

use App\Models\AuthOtpCode;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class AuthPasswordApiTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $key;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();

        $owner = User::factory()->create();
        $this->project = $owner->projects()->create(['name' => 'Test', 'plan' => 'free', 'storage_quota_bytes' => 5 * 1024 * 1024]);
        $this->project->services()->where('service', 'auth')->update(['enabled_at' => now()]);
        $this->key = $this->project->issueApiKey('public', 'Default public key');
    }

    private function knownCode(string $purpose): void
    {
        AuthOtpCode::query()->where('purpose', $purpose)->latest('id')->firstOrFail()
            ->forceFill(['code_hash' => Hash::make('123456')])->save();
    }

    public function test_sign_up_requires_email_verification_then_signs_in(): void
    {
        $this->withToken($this->key)
            ->postJson('/api/v1/auth/signup', ['email' => 'ada@example.com', 'password' => 'secret-pass', 'name' => 'Ada'])
            ->assertCreated()
            ->assertJsonPath('data.verification_required', true)
            ->assertJsonMissingPath('data.access_token');

        $this->withToken($this->key)
            ->postJson('/api/v1/auth/login', ['email' => 'ada@example.com', 'password' => 'secret-pass'])
            ->assertForbidden()
            ->assertJsonPath('code', 'email_not_verified');

        $this->knownCode('verify_email');

        $this->withToken($this->key)
            ->postJson('/api/v1/auth/email/verify', ['email' => 'ada@example.com', 'code' => '123456'])
            ->assertOk()
            ->assertJsonStructure(['data' => ['access_token', 'user' => ['uuid', 'email']]]);

        $token = $this->withToken($this->key)
            ->postJson('/api/v1/auth/login', ['email' => 'ada@example.com', 'password' => 'secret-pass'])
            ->assertOk()
            ->json('data.access_token');

        $this->withHeaders(['X-Project-Key' => $this->key])->withToken($token)
            ->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('data.user.email', 'ada@example.com');

        $this->assertDatabaseHas('project_auth_users', ['email' => 'ada@example.com', 'last_sign_in_provider' => 'email_password']);
    }

    public function test_wrong_password_and_unknown_email_get_the_same_answer(): void
    {
        $this->project->authUsers()->create(['email' => 'ada@example.com', 'password' => 'secret-pass']);

        foreach ([['ada@example.com', 'nope-nope'], ['ghost@example.com', 'secret-pass']] as [$email, $password]) {
            $this->withToken($this->key)
                ->postJson('/api/v1/auth/login', ['email' => $email, 'password' => $password])
                ->assertUnauthorized()
                ->assertJsonPath('code', 'invalid_credentials');
        }
    }

    public function test_existing_accounts_and_weak_passwords_are_rejected(): void
    {
        $this->project->authUsers()->create(['email' => 'otp@example.com']);

        $this->withToken($this->key)
            ->postJson('/api/v1/auth/signup', ['email' => 'otp@example.com', 'password' => 'secret-pass'])
            ->assertStatus(422)
            ->assertJsonPath('code', 'email_taken');

        $this->withToken($this->key)
            ->postJson('/api/v1/auth/signup', ['email' => 'new@example.com', 'password' => 'short'])
            ->assertStatus(422)
            ->assertJsonPath('code', 'weak_password');
    }

    public function test_password_reset_sets_a_new_password_and_closes_sessions(): void
    {
        $user = $this->project->authUsers()->create(['email' => 'ada@example.com', 'password' => 'old-password']);
        $user->createToken('old-session');
        $user->passkeys()->create(['project_id' => $this->project->id, 'credential_id' => 'intruder-key', 'record' => '{}']);

        $this->withToken($this->key)->postJson('/api/v1/auth/password/forgot', ['email' => 'ghost@example.com'])->assertOk();
        $this->assertSame(0, AuthOtpCode::query()->count(), 'No code for unknown e-mails.');

        $this->withToken($this->key)->postJson('/api/v1/auth/password/forgot', ['email' => 'ada@example.com'])->assertOk();
        $this->knownCode('reset_password');

        $this->withToken($this->key)
            ->postJson('/api/v1/auth/password/reset', ['email' => 'ada@example.com', 'code' => '123456', 'password' => 'new-password'])
            ->assertOk();

        $this->assertSame(1, $user->tokens()->count(), 'Old sessions revoked, only the new one remains.');
        $this->assertSame(0, $user->passkeys()->count(), 'Passkeys revoked: one may belong to an intruder.');
        $this->withToken($this->key)
            ->postJson('/api/v1/auth/login', ['email' => 'ada@example.com', 'password' => 'new-password'])
            ->assertOk();
    }

    public function test_disabled_providers_are_refused(): void
    {
        $this->project->authProvider('email_password')->fill(['enabled' => false])->save();

        $this->withToken($this->key)
            ->postJson('/api/v1/auth/login', ['email' => 'ada@example.com', 'password' => 'secret-pass'])
            ->assertForbidden()
            ->assertJsonPath('code', 'provider_disabled');
    }

    public function test_sessions_from_another_project_are_rejected(): void
    {
        $user = $this->project->authUsers()->create(['email' => 'ada@example.com', 'password' => 'secret-pass']);
        $token = $user->createToken('session')->plainTextToken;

        $other = User::factory()->create()->projects()->create(['name' => 'Other', 'plan' => 'free', 'storage_quota_bytes' => 1024]);
        $other->services()->where('service', 'auth')->update(['enabled_at' => now()]);
        $otherKey = $other->issueApiKey('public', 'Other key');

        $this->withHeaders(['X-Project-Key' => $otherKey])->withToken($token)
            ->getJson('/api/v1/auth/me')
            ->assertUnauthorized()
            ->assertJsonPath('code', 'invalid_session');
    }
}
