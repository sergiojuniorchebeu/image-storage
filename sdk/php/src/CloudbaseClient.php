<?php

namespace Cloudbase;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

/**
 * Server-side client. Storage and Database use the secret key; end-user
 * authentication endpoints require the project key.
 */
class CloudbaseClient
{
    public function __construct(
        private readonly string $baseUrl,
        private readonly string $secretKey,
        private readonly ?string $projectKey = null,
    ) {}

    /** @return array<string, mixed> */
    public function signUp(string $email, string $password, ?string $name = null): array
    {
        return $this->auth('signup', array_filter(['email' => $email, 'password' => $password, 'name' => $name]));
    }

    /** @return array<string, mixed> */
    public function signIn(string $email, string $password): array
    {
        return $this->auth('login', ['email' => $email, 'password' => $password]);
    }

    /** @return array<string, mixed> */
    public function verifyEmail(string $email, string $code): array
    {
        return $this->auth('email/verify', ['email' => $email, 'code' => $code]);
    }

    /** @return array<string, mixed> */
    public function forgotPassword(string $email): array
    {
        return $this->auth('password/forgot', ['email' => $email]);
    }

    /** @return array<string, mixed> */
    public function resetPassword(string $email, string $code, string $password): array
    {
        return $this->auth('password/reset', ['email' => $email, 'code' => $code, 'password' => $password]);
    }

    /** @return array<string, mixed> */
    public function requestOtp(string $email, ?string $name = null): array
    {
        return $this->auth('otp/request', array_filter(['email' => $email, 'name' => $name]));
    }

    /** @return array<string, mixed> */
    public function verifyOtp(string $email, string $code): array
    {
        return $this->auth('otp/verify', ['email' => $email, 'code' => $code]);
    }

    /**
     * URL to redirect the browser to for Google/GitHub sign-in. $redirectTo
     * must be listed in the project's redirect URLs.
     */
    public function oauthUrl(string $provider, string $redirectTo, ?string $codeChallenge = null): string
    {
        return "{$this->baseUrl}/api/v1/auth/oauth/{$provider}/authorize?".http_build_query(array_filter([
            'project_key' => $this->requirePublicKey(),
            'redirect_to' => $redirectTo,
            'code_challenge' => $codeChallenge,
            'code_challenge_method' => $codeChallenge !== null ? 'S256' : null,
        ]));
    }

    /** @return array<string, mixed> */
    public function exchangeOAuthCode(string $code, ?string $codeVerifier = null): array
    {
        return $this->auth('oauth/exchange', array_filter(['code' => $code, 'code_verifier' => $codeVerifier]));
    }

    /**
     * Passkey sign-in, for web back-ends relaying the browser's WebAuthn calls.
     *
     * @return array<string, mixed> {challenge_id, options}
     */
    public function passkeyLoginOptions(?string $email = null): array
    {
        return $this->auth('passkeys/login/options', array_filter(['email' => $email]));
    }

    /**
     * @param  array<string, mixed>  $credential  JSON from navigator.credentials.get()
     * @return array<string, mixed>
     */
    public function signInWithPasskey(string $challengeId, array $credential): array
    {
        return $this->auth('passkeys/login', ['challenge_id' => $challengeId, 'credential' => $credential]);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function auth(string $path, array $payload): array
    {
        return $this->request($this->requirePublicKey())->post("{$this->baseUrl}/api/v1/auth/{$path}", $payload)->throw()->json();
    }

    private function requirePublicKey(): string
    {
        return $this->projectKey ?? throw new \LogicException('Passez la clé projet (pk_live_…) au constructeur pour utiliser l’authentification.');
    }

    private function request(string $key): PendingRequest
    {
        return Http::acceptJson()->withHeaders(['X-Project-Key' => $key]);
    }
}
