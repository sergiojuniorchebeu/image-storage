<?php

namespace App\Services\OAuth;

use App\Models\Project;
use App\Models\ProjectAuthUser;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\AbstractProvider;
use Laravel\Socialite\Two\GithubProvider;
use Laravel\Socialite\Two\GoogleProvider;
use Laravel\Socialite\Two\User;

class SocialiteOAuthGateway implements OAuthGateway
{
    public function authorizationUrl(Project $project, string $provider, string $state, string $callbackUrl): string
    {
        return $this->driver($project, $provider, $callbackUrl)
            ->with(['state' => $state])
            ->redirect()
            ->getTargetUrl();
    }

    public function profile(Project $project, string $provider, string $callbackUrl): OAuthProfile
    {
        /** @var User $user */
        $user = $this->driver($project, $provider, $callbackUrl)->user();

        // Google tells us explicitly; Socialite's GitHub driver only returns the
        // primary *verified* address (or null), so a non-null e-mail is verified.
        $verified = match ($provider) {
            'google' => (bool) ($user->getRaw()['email_verified'] ?? false),
            default => $user->getEmail() !== null,
        };

        return new OAuthProfile(
            id: (string) $user->getId(),
            email: $user->getEmail() !== null ? ProjectAuthUser::normalizeEmail($user->getEmail()) : null,
            emailVerified: $verified,
            name: $user->getName() ?: $user->getNickname(),
            avatarUrl: $user->getAvatar(),
        );
    }

    private function driver(Project $project, string $provider, string $callbackUrl): AbstractProvider
    {
        $config = $project->authProvider($provider);

        /** @var AbstractProvider $driver */
        $driver = Socialite::buildProvider(
            $provider === 'google' ? GoogleProvider::class : GithubProvider::class,
            [
                'client_id' => $config->setting('client_id'),
                'client_secret' => $config->secrets['client_secret'] ?? null,
                'redirect' => $callbackUrl,
            ],
        );

        // Cloudbase carries its own state (project + return URL), not the session.
        return $driver->stateless();
    }
}
