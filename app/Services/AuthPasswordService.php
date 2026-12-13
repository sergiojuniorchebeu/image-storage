<?php

namespace App\Services;

use App\Exceptions\AuthFlowException;
use App\Mail\AuthMail;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

/** E-mail + password accounts for a project's end users. */
class AuthPasswordService
{
    public function __construct(
        private readonly AuthOtpService $codes,
        private readonly AuthMailer $mailer,
    ) {}

    /**
     * @return array{user: ProjectAuthUser, verification_required: bool, debug_code: ?string}
     */
    public function signUp(Project $project, string $email, string $password, ?string $name = null): array
    {
        $this->assertPasswordPolicy($project, $password);

        // Existing accounts (including OTP-only ones) must go through the
        // reset flow, which proves ownership of the address first.
        if ($project->authUsers()->where('email', $email)->exists()) {
            throw new AuthFlowException('Un compte existe déjà avec cette adresse. Connectez-vous ou réinitialisez le mot de passe.', 'email_taken', 422);
        }

        $user = $project->authUsers()->create(['email' => $email, 'name' => $name, 'password' => $password]);
        $verificationRequired = (bool) $project->authProvider('email_password')->setting('require_email_verification');
        $debugCode = $verificationRequired ? $this->codes->issue($project, $email, AuthOtpService::VERIFY_EMAIL) : null;

        return ['user' => $user, 'verification_required' => $verificationRequired, 'debug_code' => $debugCode];
    }

    public function signIn(Project $project, string $email, string $password): ProjectAuthUser
    {
        $user = $project->authUsers()->where('email', $email)->first();

        // Same message whether the e-mail exists or not.
        if ($user === null || $user->password === null || ! Hash::check($password, $user->password)) {
            throw new AuthFlowException('E-mail ou mot de passe incorrect.', 'invalid_credentials', 401);
        }

        if ($user->email_verified_at === null && $project->authProvider('email_password')->setting('require_email_verification')) {
            throw new AuthFlowException('Confirmez votre adresse e-mail avant de vous connecter.', 'email_not_verified', 403);
        }

        return $user;
    }

    public function resendVerification(Project $project, string $email): ?string
    {
        $user = $project->authUsers()->where('email', $email)->first();

        if ($user === null || $user->email_verified_at !== null) {
            return null; // Nothing to do, and nothing revealed.
        }

        return $this->codes->issue($project, $email, AuthOtpService::VERIFY_EMAIL);
    }

    public function verifyEmail(Project $project, string $email, string $code): ProjectAuthUser
    {
        $this->consumeOrFail($project, $email, $code, AuthOtpService::VERIFY_EMAIL);

        $user = $project->authUsers()->where('email', $email)->firstOrFail();
        $user->forceFill(['email_verified_at' => $user->email_verified_at ?? now()])->save();

        return $user;
    }

    public function forgotPassword(Project $project, string $email): ?string
    {
        if (! $project->authUsers()->where('email', $email)->exists()) {
            return null; // Never reveal whether an account exists.
        }

        return $this->codes->issue($project, $email, AuthOtpService::RESET_PASSWORD);
    }

    public function resetPassword(Project $project, string $email, string $code, string $password): ProjectAuthUser
    {
        $this->assertPasswordPolicy($project, $password);
        $this->consumeOrFail($project, $email, $code, AuthOtpService::RESET_PASSWORD);

        $user = $project->authUsers()->where('email', $email)->firstOrFail();
        // Receiving the code proves ownership of the address. A reset means
        // "my account may be compromised": every session and every passkey
        // (one may have been added by an intruder) is revoked. OAuth links
        // stay: they require the provider to vouch for this same address.
        $user->forceFill(['password' => $password, 'email_verified_at' => $user->email_verified_at ?? now()])->save();
        $user->tokens()->delete();
        $passkeys = $user->passkeys()->delete();

        $this->mailer->send($user->email, AuthMail::notice($project, 'Mot de passe modifié', [
            'Le mot de passe de votre compte vient d’être modifié. Toutes vos sessions'
            .($passkeys > 0 ? " et vos {$passkeys} passkey(s)" : '').' ont été révoquées.',
            'Si vous n’êtes pas à l’origine de ce changement, réinitialisez à nouveau votre mot de passe.',
        ]));

        return $user;
    }

    public function assertPasswordPolicy(Project $project, string $password): void
    {
        $min = (int) $project->authProvider('email_password')->setting('password_min_length');

        if (mb_strlen($password) < $min) {
            throw new AuthFlowException("Le mot de passe doit contenir au moins {$min} caractères.", 'weak_password', 422);
        }
    }

    private function consumeOrFail(Project $project, string $email, string $code, string $purpose): void
    {
        try {
            $this->codes->consume($project, $email, $code, $purpose);
        } catch (RuntimeException $exception) {
            throw new AuthFlowException($exception->getMessage(), 'invalid_code', 422);
        }
    }
}
