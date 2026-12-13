<?php

namespace App\Services;

use App\Exceptions\AuthFlowException;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;

/** Opens an end-user session and shapes the response every sign-in method returns. */
class AuthSessionService
{
    /** @return array{user: array<string, mixed>, access_token: string, token_type: string} */
    public function start(ProjectAuthUser $user, string $provider): array
    {
        if ($user->disabled_at !== null) {
            throw self::disabled();
        }

        $user->forceFill(['last_sign_in_at' => now(), 'last_sign_in_provider' => $provider])->save();

        return [
            'user' => $this->present($user),
            ...$this->issueToken($user, $provider),
        ];
    }

    /**
     * Swaps a still-valid token for a fresh one (sliding sessions); the old
     * token stops working immediately.
     *
     * @return array<string, mixed>
     */
    public function refresh(PersonalAccessToken $token): array
    {
        /** @var ProjectAuthUser $user */
        $user = $token->tokenable;
        $provider = str_starts_with($token->name, 'auth-session:') ? substr($token->name, 13) : 'refresh';
        $token->delete();

        return ['user' => $this->present($user), ...$this->issueToken($user, $provider)];
    }

    /** @return array{access_token: string, token_type: string, expires_at: string} */
    private function issueToken(ProjectAuthUser $user, string $provider): array
    {
        $expiresAt = now()->addDays((int) config('baas.auth_session_ttl_days', 30));

        return [
            'access_token' => $user->createToken("auth-session:{$provider}", ['*'], $expiresAt)->plainTextToken,
            'token_type' => 'Bearer',
            'expires_at' => $expiresAt->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    public function present(ProjectAuthUser $user): array
    {
        return [
            ...$user->only(['uuid', 'email', 'name', 'email_verified_at', 'last_sign_in_at', 'created_at']),
            'roles' => $user->roleList(),
            'has_password' => $user->password !== null,
            'pending_email' => $user->pending_email,
        ];
    }

    public static function disabled(): AuthFlowException
    {
        return new AuthFlowException('Ce compte a été désactivé. Contactez le support de l’application.', 'account_disabled', 403);
    }

    /**
     * The end user behind `Authorization: Bearer` for this project. The
     * project key must then travel in X-Project-Key.
     *
     * @return array{0: ProjectAuthUser, 1: PersonalAccessToken}
     */
    public function fromRequest(Request $request, Project $project): array
    {
        $token = $request->header('X-Project-Key') !== null ? PersonalAccessToken::findToken((string) $request->bearerToken()) : null;
        $user = $token?->tokenable;

        $expired = $token?->expires_at !== null && $token->expires_at->isPast();

        if ($expired || ! $user instanceof ProjectAuthUser || $user->project_id !== $project->id) {
            throw new AuthFlowException('Session invalide ou expirée.', 'invalid_session', 401);
        }
        if ($user->disabled_at !== null) {
            throw self::disabled();
        }

        return [$user, $token];
    }
}
