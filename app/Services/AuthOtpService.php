<?php

namespace App\Services;

use App\Mail\AuthMail;
use App\Models\AuthOtpCode;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use RuntimeException;

/**
 * Six-digit codes sent by e-mail. One mechanism for every purpose:
 * passwordless login, e-mail verification and password reset.
 */
class AuthOtpService
{
    public const LOGIN = 'login';

    public const VERIFY_EMAIL = 'verify_email';

    public const RESET_PASSWORD = 'reset_password';

    public const CHANGE_EMAIL = 'change_email';

    private const MAX_ATTEMPTS = 5;

    public function __construct(private readonly AuthMailer $mailer) {}

    public function request(Project $project, string $email, ?string $name = null): ?string
    {
        $project->authUsers()->firstOrCreate(['email' => $email], ['name' => $name]);

        return $this->issue($project, $email, self::LOGIN);
    }

    public function verify(Project $project, string $email, string $code): ProjectAuthUser
    {
        $this->consume($project, $email, $code, self::LOGIN);

        $user = $project->authUsers()->where('email', $email)->firstOrFail();
        $user->forceFill(['email_verified_at' => $user->email_verified_at ?? now()])->save();

        return $user;
    }

    /**
     * Sends a fresh code and returns it in local environments (for tests and
     * the dashboard), null in production.
     */
    public function issue(Project $project, string $email, string $purpose): ?string
    {
        // Per-address caps, independent of the caller's IP.
        $hourKey = $this->key('issue-hour', $project, $email);
        $dayKey = $this->key('issue-day', $project, $email);

        if (RateLimiter::tooManyAttempts($hourKey, (int) config('baas.auth_code_max_per_hour', 5))
            || RateLimiter::tooManyAttempts($dayKey, (int) config('baas.auth_code_max_per_day', 20))) {
            throw new RuntimeException('Trop de codes demandés pour cette adresse. Réessayez plus tard.');
        }

        $recent = AuthOtpCode::query()
            ->where('project_id', $project->id)
            ->where('email', $email)
            ->where('purpose', $purpose)
            ->where('expires_at', '>', now()->addMinutes($this->ttl())->subMinute())
            ->exists();

        if ($recent) {
            throw new RuntimeException('Patientez une minute avant de demander un nouveau code.');
        }

        AuthOtpCode::query()
            ->where('project_id', $project->id)
            ->where('email', $email)
            ->where('purpose', $purpose)
            ->whereNull('consumed_at')
            ->update(['consumed_at' => now()]);

        RateLimiter::hit($hourKey, 3600);
        RateLimiter::hit($dayKey, 86400);

        $code = (string) random_int(100000, 999999);
        AuthOtpCode::query()->create([
            'project_id' => $project->id,
            'email' => $email,
            'purpose' => $purpose,
            'code_hash' => Hash::make($code),
            'attempts' => 0,
            'expires_at' => now()->addMinutes($this->ttl()),
        ]);

        [$heading, $sentence] = match ($purpose) {
            self::VERIFY_EMAIL => ['Confirmez votre adresse e-mail', 'Saisissez ce code dans l’application pour confirmer votre adresse.'],
            self::RESET_PASSWORD => ['Réinitialisation du mot de passe', 'Saisissez ce code dans l’application pour choisir un nouveau mot de passe.'],
            self::CHANGE_EMAIL => ['Confirmez votre nouvelle adresse', 'Saisissez ce code dans l’application pour utiliser cette adresse sur votre compte.'],
            default => ['Votre code de connexion', 'Saisissez ce code dans l’application pour vous connecter.'],
        };

        $this->mailer->send($email, AuthMail::code($project, $heading, [$sentence], $code, $this->ttl()));

        return app()->isLocal() ? $code : null;
    }

    /** Validates and burns a code; throws on any failure with one generic message. */
    public function consume(Project $project, string $email, string $code, string $purpose): void
    {
        // After too many wrong codes the address is locked, even for a right one:
        // requesting fresh codes must not give an attacker unlimited guesses.
        $failures = $this->key('failures', $project, $email);
        if (RateLimiter::tooManyAttempts($failures, (int) config('baas.auth_code_max_failures_per_hour', 10))) {
            throw new RuntimeException('Trop de codes erronés. Cette adresse est bloquée pendant une heure.');
        }

        $otp = AuthOtpCode::query()
            ->where('project_id', $project->id)
            ->where('email', $email)
            ->where('purpose', $purpose)
            ->whereNull('consumed_at')
            ->latest('id')
            ->first();

        if ($otp === null || $otp->expires_at->isPast() || $otp->attempts >= self::MAX_ATTEMPTS) {
            RateLimiter::hit($failures, 3600);
            throw new RuntimeException('Le code est invalide ou expiré.');
        }

        $otp->increment('attempts');

        if (! Hash::check($code, $otp->code_hash)) {
            RateLimiter::hit($failures, 3600);
            throw new RuntimeException('Le code est invalide ou expiré.');
        }

        $otp->update(['consumed_at' => now()]);
    }

    private function key(string $kind, Project $project, string $email): string
    {
        return "auth-code:{$kind}:{$project->id}:".sha1(mb_strtolower($email));
    }

    private function ttl(): int
    {
        return (int) config('baas.auth_code_ttl_minutes', 10);
    }
}
