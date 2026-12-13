<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use App\Services\OAuth\OAuthGateway;
use App\Services\OAuth\OAuthProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FakeOAuthGateway implements OAuthGateway
{
    public ?OAuthProfile $profile = null;

    public function authorizationUrl(Project $project, string $provider, string $state, string $callbackUrl): string
    {
        return "https://provider.test/{$provider}/authorize?client_id={$project->authProvider($provider)->setting('client_id')}&state={$state}";
    }

    public function profile(Project $project, string $provider, string $callbackUrl): OAuthProfile
    {
        return $this->profile ?? throw new \RuntimeException('No profile configured.');
    }
}

class AuthOAuthApiTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $key;

    private FakeOAuthGateway $gateway;

    private const VERIFIER = 'a-very-long-pkce-code-verifier-string-0123456789-abcdef';

    protected function setUp(): void
    {
        parent::setUp();

        $this->gateway = new FakeOAuthGateway;
        $this->app->instance(OAuthGateway::class, $this->gateway);

        $owner = User::factory()->create();
        $this->project = $owner->projects()->create(['name' => 'Test', 'plan' => 'free', 'storage_quota_bytes' => 1024]);
        $this->project->services()->where('service', 'auth')->update(['enabled_at' => now()]);
        $this->project->forceFill(['auth_redirect_urls' => ['myapp://callback', 'https://app.example.com/auth/callback']])->save();
        $this->key = $this->project->issueApiKey('public', 'Default public key');
    }

    private function configureGoogle(): void
    {
        $this->project->authProvider('google')->fill([
            'enabled' => true,
            'settings' => ['client_id' => 'google-client'],
            'secrets' => ['client_secret' => 'google-secret'],
        ])->save();
    }

    private function challenge(): string
    {
        return rtrim(strtr(base64_encode(hash('sha256', self::VERIFIER, true)), '+/', '-_'), '=');
    }

    /** Runs authorize + callback and returns the query of the final redirect. */
    private function roundTrip(string $redirectTo = 'myapp://callback'): array
    {
        $location = $this->get('/api/v1/auth/oauth/google/authorize?'.http_build_query([
            'project_key' => $this->key,
            'redirect_to' => $redirectTo,
            'code_challenge' => $this->challenge(),
            'code_challenge_method' => 'S256',
        ]))->assertRedirect()->headers->get('Location');

        $this->assertStringStartsWith('https://provider.test/google/authorize?client_id=google-client', $location);
        parse_str((string) parse_url($location, PHP_URL_QUERY), $query);

        $back = $this->get("/api/v1/auth/oauth/google/callback?state={$query['state']}&code=provider-code")
            ->assertRedirect()->headers->get('Location');

        $this->assertStringStartsWith($redirectTo.'?', $back);
        parse_str((string) parse_url($back, PHP_URL_QUERY), $result);

        return $result;
    }

    public function test_full_google_flow_creates_a_verified_user_and_a_session(): void
    {
        $this->configureGoogle();
        $this->gateway->profile = new OAuthProfile('g-123', 'ada@example.com', true, 'Ada', 'https://img.test/ada.png');

        $result = $this->roundTrip();

        $this->withHeaders(['X-Project-Key' => $this->key])
            ->postJson('/api/v1/auth/oauth/exchange', ['code' => $result['code'], 'code_verifier' => self::VERIFIER])
            ->assertOk()
            ->assertJsonPath('data.user.email', 'ada@example.com')
            ->assertJsonStructure(['data' => ['access_token']]);

        $user = $this->project->authUsers()->where('email', 'ada@example.com')->firstOrFail();
        $this->assertNotNull($user->email_verified_at);
        $this->assertSame('google', $user->last_sign_in_provider);
        $this->assertDatabaseHas('project_auth_identities', ['provider' => 'google', 'provider_user_id' => 'g-123', 'project_auth_user_id' => $user->id]);

        // One-time code.
        $this->withHeaders(['X-Project-Key' => $this->key])
            ->postJson('/api/v1/auth/oauth/exchange', ['code' => $result['code'], 'code_verifier' => self::VERIFIER])
            ->assertStatus(422)
            ->assertJsonPath('code', 'invalid_code');
    }

    public function test_verified_email_links_to_an_existing_password_account(): void
    {
        $this->configureGoogle();
        $existing = $this->project->authUsers()->create(['email' => 'ada@example.com', 'password' => 'secret-pass']);
        $this->gateway->profile = new OAuthProfile('g-123', 'ada@example.com', true, 'Ada', null);

        $this->roundTrip();

        $this->assertSame(1, $this->project->authUsers()->count());
        $this->assertSame(1, $existing->identities()->count());
    }

    public function test_unverified_provider_emails_are_refused(): void
    {
        $this->configureGoogle();
        $this->gateway->profile = new OAuthProfile('g-123', 'ada@example.com', false, 'Ada', null);

        $result = $this->roundTrip();

        $this->assertSame('email_not_verified', $result['error']);
        $this->assertSame(0, $this->project->authUsers()->count());
    }

    public function test_wrong_pkce_verifier_is_rejected(): void
    {
        $this->configureGoogle();
        $this->gateway->profile = new OAuthProfile('g-123', 'ada@example.com', true, 'Ada', null);

        $result = $this->roundTrip();

        $this->withHeaders(['X-Project-Key' => $this->key])
            ->postJson('/api/v1/auth/oauth/exchange', ['code' => $result['code'], 'code_verifier' => str_repeat('x', 50)])
            ->assertStatus(422);
    }

    public function test_unlisted_redirect_urls_never_receive_a_redirect(): void
    {
        $this->configureGoogle();

        $this->get('/api/v1/auth/oauth/google/authorize?'.http_build_query([
            'project_key' => $this->key,
            'redirect_to' => 'https://evil.example.com/steal',
        ]))->assertStatus(400)->assertSee('pas autorisée', false);
    }

    public function test_unconfigured_provider_sends_an_error_back_to_the_app(): void
    {
        $this->project->authProvider('github')->fill(['enabled' => true])->save();

        $location = $this->get('/api/v1/auth/oauth/github/authorize?'.http_build_query([
            'project_key' => $this->key,
            'redirect_to' => 'myapp://callback',
        ]))->assertRedirect()->headers->get('Location');

        $this->assertStringContainsString('error=provider_not_configured', $location);
    }

    public function test_exchange_codes_are_bound_to_their_project(): void
    {
        $this->configureGoogle();
        $this->gateway->profile = new OAuthProfile('g-123', 'ada@example.com', true, 'Ada', null);
        $result = $this->roundTrip();

        $other = User::factory()->create()->projects()->create(['name' => 'Other', 'plan' => 'free', 'storage_quota_bytes' => 1024]);
        $other->services()->where('service', 'auth')->update(['enabled_at' => now()]);

        $this->withHeaders(['X-Project-Key' => $other->issueApiKey('public', 'k')])
            ->postJson('/api/v1/auth/oauth/exchange', ['code' => $result['code'], 'code_verifier' => self::VERIFIER])
            ->assertStatus(422);
    }

    public function test_expired_or_forged_state_shows_an_error_page(): void
    {
        $this->get('/api/v1/auth/oauth/google/callback?state=forged&code=x')
            ->assertStatus(400)
            ->assertSee('Connexion impossible');
    }
}
