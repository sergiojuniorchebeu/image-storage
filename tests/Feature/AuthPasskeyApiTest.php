<?php

namespace Tests\Feature;

use App\Models\AuthOtpCode;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Models\User;
use App\Services\PasskeyService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use Tests\Support\SoftwareAuthenticator;
use Tests\TestCase;

class AuthPasskeyApiTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $key;

    private ProjectAuthUser $user;

    private string $session;

    private const FINGERPRINT = 'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C';

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();

        $owner = User::factory()->create();
        $this->project = $owner->projects()->create(['name' => 'Mon App', 'plan' => 'free', 'storage_quota_bytes' => 1024]);
        $this->project->services()->where('service', 'auth')->update(['enabled_at' => now()]);
        $this->project->authProvider('passkey')->fill([
            'enabled' => true,
            'settings' => ['rp_id' => 'monapp.com', 'android_package' => 'com.monapp', 'android_sha256' => [self::FINGERPRINT]],
        ])->save();
        $this->key = $this->project->issueApiKey('public', 'Default public key');

        $this->user = $this->project->authUsers()->create(['email' => 'ada@example.com', 'password' => 'secret-pass']);
        $this->session = $this->user->createToken('session')->plainTextToken;
    }

    private function api(?string $session = null): static
    {
        $this->withHeaders(['X-Project-Key' => $this->key]);
        if ($session !== null) {
            $this->withToken($session);
        }

        return $this;
    }

    private function registerWith(SoftwareAuthenticator $authenticator, ?string $origin = null): TestResponse
    {
        $options = $this->api($this->session)->postJson('/api/v1/auth/passkeys/register/options')->assertOk()->json('data');
        $this->assertSame('monapp.com', $options['options']['rp']['id']);

        return $this->api($this->session)->postJson('/api/v1/auth/passkeys/register', [
            'challenge_id' => $options['challenge_id'],
            'credential' => $authenticator->create($options['options'], $origin),
            'name' => 'iPhone de Ada',
        ]);
    }

    public function test_register_then_sign_in_with_a_discoverable_passkey(): void
    {
        $authenticator = new SoftwareAuthenticator('monapp.com', 'https://monapp.com');
        $this->registerWith($authenticator)->assertCreated()->assertJsonPath('data.name', 'iPhone de Ada');

        $this->assertDatabaseHas('project_auth_passkeys', ['project_auth_user_id' => $this->user->id, 'name' => 'iPhone de Ada']);

        foreach ([1, 2] as $attempt) {
            $options = $this->api()->postJson('/api/v1/auth/passkeys/login/options')->assertOk()->json('data');
            $this->assertSame([], $options['options']['allowCredentials'] ?? []);

            $this->api()->postJson('/api/v1/auth/passkeys/login', [
                'challenge_id' => $options['challenge_id'],
                'credential' => $authenticator->get($options['options'], $this->user->uuid),
            ])->assertOk()->assertJsonPath('data.user.email', 'ada@example.com')->assertJsonStructure(['data' => ['access_token']]);
        }

        $this->assertSame('passkey', $this->user->fresh()->last_sign_in_provider);
    }

    public function test_sign_in_with_email_lists_the_users_passkeys(): void
    {
        $this->registerWith(new SoftwareAuthenticator('monapp.com', 'https://monapp.com'))->assertCreated();

        $options = $this->api()->postJson('/api/v1/auth/passkeys/login/options', ['email' => 'ada@example.com'])->json('data.options');
        $this->assertCount(1, $options['allowCredentials']);
    }

    public function test_android_app_origin_is_accepted_when_its_signing_key_is_configured(): void
    {
        $origin = 'android:apk-key-hash:'.PasskeyService::apkKeyHash(self::FINGERPRINT);
        $this->registerWith(new SoftwareAuthenticator('monapp.com', $origin))->assertCreated();
    }

    public function test_foreign_origins_are_rejected(): void
    {
        $this->registerWith(new SoftwareAuthenticator('monapp.com', 'https://evil.example.com'))
            ->assertStatus(422)
            ->assertJsonPath('code', 'invalid_credential');
    }

    public function test_a_challenge_cannot_be_replayed(): void
    {
        $authenticator = new SoftwareAuthenticator('monapp.com', 'https://monapp.com');
        $this->registerWith($authenticator)->assertCreated();

        $options = $this->api()->postJson('/api/v1/auth/passkeys/login/options')->json('data');
        $credential = $authenticator->get($options['options'], $this->user->uuid);
        $payload = ['challenge_id' => $options['challenge_id'], 'credential' => $credential];

        $this->api()->postJson('/api/v1/auth/passkeys/login', $payload)->assertOk();
        $this->api()->postJson('/api/v1/auth/passkeys/login', $payload)->assertStatus(422)->assertJsonPath('code', 'invalid_challenge');
    }

    public function test_registration_requires_a_session(): void
    {
        $this->api()->postJson('/api/v1/auth/passkeys/register/options')->assertUnauthorized()->assertJsonPath('code', 'invalid_session');
    }

    public function test_unconfigured_projects_are_told_so(): void
    {
        $this->project->authProvider('passkey')->fill(['settings' => ['rp_id' => null]])->save();

        $this->api()->postJson('/api/v1/auth/passkeys/login/options')->assertForbidden()->assertJsonPath('code', 'provider_not_configured');
    }

    public function test_users_can_list_and_delete_their_passkeys(): void
    {
        $this->registerWith(new SoftwareAuthenticator('monapp.com', 'https://monapp.com'))->assertCreated();

        $uuid = $this->api($this->session)->getJson('/api/v1/auth/passkeys')->assertOk()->assertJsonCount(1, 'data')->json('data.0.uuid');
        $this->api($this->session)->deleteJson("/api/v1/auth/passkeys/{$uuid}")->assertOk();
        $this->assertSame(0, $this->user->passkeys()->count());
    }

    /** @return array{challenge_id: string, options: array<string, mixed>, verification_required: bool} */
    private function signUpOptions(string $email): array
    {
        return $this->api()->postJson('/api/v1/auth/passkeys/signup/options', ['email' => $email, 'name' => 'Grace'])
            ->assertOk()
            ->json('data');
    }

    private function knownCode(): void
    {
        AuthOtpCode::query()->where('purpose', 'verify_email')->latest('id')->firstOrFail()
            ->forceFill(['code_hash' => Hash::make('123456')])->save();
    }

    public function test_passkey_only_sign_up_with_an_emailed_code(): void
    {
        $authenticator = new SoftwareAuthenticator('monapp.com', 'https://monapp.com');
        $flow = $this->signUpOptions('grace@example.com');
        $this->assertTrue($flow['verification_required']);
        $this->assertSame('grace@example.com', $flow['options']['user']['name']);
        $this->assertSame(0, $this->project->authUsers()->where('email', 'grace@example.com')->count(), 'No account before step 2.');
        $this->knownCode();

        $this->api()->postJson('/api/v1/auth/passkeys/signup', [
            'challenge_id' => $flow['challenge_id'],
            'credential' => $authenticator->create($flow['options']),
            'code' => '123456',
        ])->assertCreated()->assertJsonPath('data.user.email', 'grace@example.com')->assertJsonStructure(['data' => ['access_token']]);

        $grace = $this->project->authUsers()->where('email', 'grace@example.com')->firstOrFail();
        $this->assertNotNull($grace->email_verified_at);
        $this->assertNull($grace->password);
        $this->assertSame(1, $grace->passkeys()->count());

        // The passkey's user handle is the reserved account id: sign-in works.
        $login = $this->api()->postJson('/api/v1/auth/passkeys/login/options')->json('data');
        $this->api()->postJson('/api/v1/auth/passkeys/login', [
            'challenge_id' => $login['challenge_id'],
            'credential' => $authenticator->get($login['options'], $grace->uuid),
        ])->assertOk()->assertJsonPath('data.user.email', 'grace@example.com');
    }

    public function test_a_wrong_code_keeps_the_sign_up_alive(): void
    {
        $authenticator = new SoftwareAuthenticator('monapp.com', 'https://monapp.com');
        $flow = $this->signUpOptions('grace@example.com');
        $this->knownCode();
        $credential = $authenticator->create($flow['options']);

        $this->api()->postJson('/api/v1/auth/passkeys/signup', ['challenge_id' => $flow['challenge_id'], 'credential' => $credential])
            ->assertStatus(422)->assertJsonPath('code', 'invalid_code');
        $this->api()->postJson('/api/v1/auth/passkeys/signup', ['challenge_id' => $flow['challenge_id'], 'credential' => $credential, 'code' => '000000'])
            ->assertStatus(422)->assertJsonPath('code', 'invalid_code');
        $this->api()->postJson('/api/v1/auth/passkeys/signup', ['challenge_id' => $flow['challenge_id'], 'credential' => $credential, 'code' => '123456'])
            ->assertCreated();
    }

    public function test_sign_up_refuses_existing_emails_and_can_be_disabled(): void
    {
        $this->api()->postJson('/api/v1/auth/passkeys/signup/options', ['email' => 'ada@example.com'])
            ->assertStatus(422)->assertJsonPath('code', 'email_taken');

        $provider = $this->project->authProvider('passkey');
        $provider->settings = [...$provider->settings, 'allow_signup' => false];
        $provider->save();

        $this->api()->postJson('/api/v1/auth/passkeys/signup/options', ['email' => 'grace@example.com'])
            ->assertForbidden()->assertJsonPath('code', 'signup_disabled');
    }

    public function test_sign_up_without_email_verification_when_the_project_allows_it(): void
    {
        $provider = $this->project->authProvider('passkey');
        $provider->settings = [...$provider->settings, 'require_email_verification' => false];
        $provider->save();

        $flow = $this->signUpOptions('grace@example.com');
        $this->assertFalse($flow['verification_required']);
        $this->assertSame(0, AuthOtpCode::query()->count());

        $this->api()->postJson('/api/v1/auth/passkeys/signup', [
            'challenge_id' => $flow['challenge_id'],
            'credential' => (new SoftwareAuthenticator('monapp.com', 'https://monapp.com'))->create($flow['options']),
        ])->assertCreated();

        $this->assertNull($this->project->authUsers()->where('email', 'grace@example.com')->value('email_verified_at'));
    }
}
