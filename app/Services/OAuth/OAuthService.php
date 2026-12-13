<?php

namespace App\Services\OAuth;

use App\Exceptions\AuthFlowException;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Services\AuthSessionService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Browser-based sign-in with Google/GitHub, for mobile and web apps:
 *
 *  1. authorize()  app opens /oauth/{provider}/authorize → provider consent
 *  2. callback()   provider returns to Cloudbase → user linked/created → redirect
 *                  to the app's redirect URL with a one-time `code`
 *  3. exchange()   app trades the code (+ PKCE verifier) for a session
 */
class OAuthService
{
    public const PROVIDERS = ['google', 'github'];

    public function __construct(
        private readonly OAuthGateway $gateway,
        private readonly AuthSessionService $sessions,
    ) {}

    public static function callbackUrl(string $provider): string
    {
        return route('api.auth.oauth.callback', ['provider' => $provider]);
    }

    public function authorize(Project $project, string $provider, string $redirectTo, ?string $codeChallenge, ?string $challengeMethod): string
    {
        $this->assertReady($project, $provider);

        if (! $this->isAllowedRedirect($project, $redirectTo)) {
            throw new AuthFlowException('Cette URL de redirection n’est pas autorisée pour le projet.', 'redirect_not_allowed', 400);
        }

        if ($codeChallenge !== null && $challengeMethod !== 'S256') {
            throw new AuthFlowException('Seule la méthode PKCE S256 est acceptée.', 'invalid_request', 400);
        }

        $state = Str::random(48);
        Cache::put("oauth:state:{$state}", [
            'project_id' => $project->id,
            'provider' => $provider,
            'redirect_to' => $redirectTo,
            'code_challenge' => $codeChallenge,
        ], now()->addMinutes((int) config('baas.oauth_state_ttl_minutes', 10)));

        return $this->gateway->authorizationUrl($project, $provider, $state, self::callbackUrl($provider));
    }

    /**
     * Handles the provider's return and gives back the URL to send the browser
     * to: the app's redirect URL with either `code` or `error`.
     *
     * @return array{redirect: string|null, error: ?string}
     */
    public function callback(string $provider, string $state, ?string $providerError): array
    {
        $flow = Cache::pull("oauth:state:{$state}");

        if (! is_array($flow) || $flow['provider'] !== $provider) {
            return ['redirect' => null, 'error' => 'Session de connexion expirée ou invalide. Relancez la connexion depuis l’application.'];
        }

        $redirectTo = $flow['redirect_to'];
        $project = Project::query()->find($flow['project_id']);

        if ($providerError !== null) {
            return ['redirect' => $this->withParams($redirectTo, ['error' => 'access_denied', 'error_description' => 'Connexion annulée.']), 'error' => null];
        }

        try {
            if ($project === null) {
                throw new AuthFlowException('Projet introuvable.', 'invalid_request', 400);
            }
            $this->assertReady($project, $provider);

            $profile = $this->gateway->profile($project, $provider, self::callbackUrl($provider));
            $user = $this->link($project, $provider, $profile);
        } catch (AuthFlowException $exception) {
            return ['redirect' => $this->withParams($redirectTo, ['error' => $exception->errorCode, 'error_description' => $exception->getMessage()]), 'error' => null];
        } catch (\Throwable $exception) {
            report($exception);

            return ['redirect' => $this->withParams($redirectTo, ['error' => 'provider_error', 'error_description' => 'Le fournisseur a refusé la connexion.']), 'error' => null];
        }

        $code = Str::random(48);
        Cache::put("oauth:exchange:{$code}", [
            'project_id' => $project->id,
            'user_id' => $user->id,
            'provider' => $provider,
            'code_challenge' => $flow['code_challenge'],
        ], now()->addMinutes((int) config('baas.oauth_exchange_ttl_minutes', 5)));

        return ['redirect' => $this->withParams($redirectTo, ['code' => $code]), 'error' => null];
    }

    /** @return array<string, mixed> */
    public function exchange(Project $project, string $code, ?string $codeVerifier): array
    {
        $grant = Cache::pull("oauth:exchange:{$code}");

        if (! is_array($grant) || $grant['project_id'] !== $project->id) {
            throw new AuthFlowException('Code d’échange invalide ou expiré.', 'invalid_code', 422);
        }

        if ($grant['code_challenge'] !== null) {
            $expected = rtrim(strtr(base64_encode(hash('sha256', (string) $codeVerifier, true)), '+/', '-_'), '=');
            if ($codeVerifier === null || ! hash_equals($grant['code_challenge'], $expected)) {
                throw new AuthFlowException('Vérification PKCE échouée.', 'invalid_code', 422);
            }
        }

        $user = $project->authUsers()->findOrFail($grant['user_id']);

        return $this->sessions->start($user, $grant['provider']);
    }

    /** Exact match on scheme, host, port and path; query and fragment ignored. */
    public function isAllowedRedirect(Project $project, string $url): bool
    {
        $normalized = $this->normalize($url);

        return $normalized !== null && in_array($normalized, array_map($this->normalize(...), $project->auth_redirect_urls ?? []), true);
    }

    public function normalize(string $url): ?string
    {
        $parts = parse_url(trim($url));
        $scheme = strtolower($parts['scheme'] ?? '');

        if ($scheme === '' || in_array($scheme, ['javascript', 'data', 'vbscript', 'file'], true)) {
            return null;
        }

        $host = strtolower($parts['host'] ?? '');
        $port = isset($parts['port']) ? ':'.$parts['port'] : '';
        $path = rtrim($parts['path'] ?? '', '/');

        if ($host === '' && $path === '') {
            return null;
        }

        return "{$scheme}://{$host}{$port}{$path}";
    }

    private function link(Project $project, string $provider, OAuthProfile $profile): ProjectAuthUser
    {
        return DB::transaction(function () use ($project, $provider, $profile): ProjectAuthUser {
            $identity = $project->authIdentities()
                ->where('provider', $provider)
                ->where('provider_user_id', $profile->id)
                ->first();

            if ($identity !== null) {
                $identity->update(['email' => $profile->email, 'avatar_url' => $profile->avatarUrl, 'last_used_at' => now()]);

                return $identity->user;
            }

            // Linking to an existing account by e-mail is only safe when the
            // provider vouches for the address.
            if ($profile->email === null || ! $profile->emailVerified) {
                throw new AuthFlowException('Ce compte n’a pas d’adresse e-mail vérifiée chez le fournisseur.', 'email_not_verified', 403);
            }

            $user = $project->authUsers()->firstOrCreate(['email' => $profile->email], ['name' => $profile->name]);
            $user->forceFill(['email_verified_at' => $user->email_verified_at ?? now()])->save();

            $user->identities()->create([
                'project_id' => $project->id,
                'provider' => $provider,
                'provider_user_id' => $profile->id,
                'email' => $profile->email,
                'avatar_url' => $profile->avatarUrl,
                'last_used_at' => now(),
            ]);

            return $user;
        });
    }

    private function assertReady(Project $project, string $provider): void
    {
        if (! in_array($provider, self::PROVIDERS, true) || ! $project->isServiceEnabled('auth') || ! $project->isAuthProviderEnabled($provider)) {
            throw new AuthFlowException('Cette méthode de connexion n’est pas activée pour ce projet.', 'provider_disabled', 403);
        }

        $config = $project->authProvider($provider);
        if (! $config->setting('client_id') || empty($config->secrets['client_secret'])) {
            throw new AuthFlowException('Le fournisseur OAuth n’est pas configuré pour ce projet.', 'provider_not_configured', 403);
        }
    }

    /** @param array<string, string> $params */
    private function withParams(string $url, array $params): string
    {
        return $url.(str_contains($url, '?') ? '&' : '?').http_build_query($params);
    }
}
