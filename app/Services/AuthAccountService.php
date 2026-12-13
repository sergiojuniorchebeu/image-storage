<?php

namespace App\Services;

use App\Exceptions\AuthFlowException;
use App\Mail\AuthMail;
use App\Models\File;
use App\Models\ProjectAuthUser;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\PersonalAccessToken;
use RuntimeException;

/**
 * What a signed-in end user can do on their own account: profile, password,
 * e-mail address, and deleting the account (required by the App Store for
 * any app that lets people sign up). Also the console's disable / enable.
 */
class AuthAccountService
{
    public function __construct(
        private readonly AuthOtpService $codes,
        private readonly AuthPasswordService $passwords,
        private readonly AuthMailer $mailer,
        private readonly FileUploadService $files,
        private readonly ProjectDatabaseService $databases,
    ) {}

    public function updateProfile(ProjectAuthUser $user, ?string $name): ProjectAuthUser
    {
        $user->forceFill(['name' => $name === null || trim($name) === '' ? null : trim($name)])->save();

        return $user;
    }

    /**
     * Sets a new password. Users who already have one must give it; others
     * (code, Google, passkey…) may add one. Other sessions are closed.
     */
    public function changePassword(ProjectAuthUser $user, PersonalAccessToken $current, ?string $currentPassword, string $password): void
    {
        if ($user->password !== null && ($currentPassword === null || ! Hash::check($currentPassword, $user->password))) {
            throw new AuthFlowException('Le mot de passe actuel est incorrect.', 'invalid_credentials', 422);
        }
        $this->passwords->assertPasswordPolicy($user->project, $password);

        $hadPassword = $user->password !== null;
        $user->forceFill(['password' => $password])->save();
        $closed = $user->tokens()->whereKeyNot($current->getKey())->delete();

        $this->mailer->send($user->email, AuthMail::notice($user->project, $hadPassword ? 'Mot de passe modifié' : 'Mot de passe ajouté', [
            $hadPassword ? 'Le mot de passe de votre compte vient d’être modifié.' : 'Un mot de passe vient d’être ajouté à votre compte.',
            ...($closed > 0 ? ["Vos autres sessions ({$closed}) ont été fermées."] : []),
            'Si vous n’êtes pas à l’origine de ce changement, réinitialisez votre mot de passe sans attendre.',
        ]));
    }

    /** Step 1: a code goes to the new address, which must not be taken. */
    public function requestEmailChange(ProjectAuthUser $user, string $email): ?string
    {
        $email = ProjectAuthUser::normalizeEmail($email);
        if ($email === $user->email) {
            throw new AuthFlowException('C’est déjà l’adresse de votre compte.', 'invalid_request', 422);
        }
        $this->assertAvailable($user, $email);

        $user->forceFill(['pending_email' => $email])->save();

        try {
            return $this->codes->issue($user->project, $email, AuthOtpService::CHANGE_EMAIL);
        } catch (RuntimeException $exception) {
            throw new AuthFlowException($exception->getMessage(), 'too_many_requests', 429);
        }
    }

    /** Step 2: the code proves the new address; the old one is told. */
    public function confirmEmailChange(ProjectAuthUser $user, string $code): ProjectAuthUser
    {
        $email = $user->pending_email ?? throw new AuthFlowException('Aucun changement d’adresse en cours.', 'invalid_request', 422);

        try {
            $this->codes->consume($user->project, $email, $code, AuthOtpService::CHANGE_EMAIL);
        } catch (RuntimeException $exception) {
            throw new AuthFlowException($exception->getMessage(), 'invalid_code', 422);
        }
        $this->assertAvailable($user, $email);

        $previous = $user->email;
        $user->forceFill(['email' => $email, 'pending_email' => null, 'email_verified_at' => now()])->save();

        $this->mailer->send($previous, AuthMail::notice($user->project, 'Adresse e-mail modifiée', [
            "L’adresse de votre compte est désormais {$email}. Les e-mails de connexion et de sécurité y seront envoyés.",
            'Si vous n’êtes pas à l’origine de ce changement, contactez le support de l’application.',
        ]));

        return $user;
    }

    /**
     * Deletes the account and, by default, everything it created: its files
     * in Storage and its documents (Collections or SQL rows with its owner).
     *
     * @return array{files: int, documents: int}
     */
    public function delete(ProjectAuthUser $user, ?string $password = null, bool $requirePassword = true, bool $withData = true, bool $notify = true): array
    {
        if ($requirePassword && $user->password !== null && ($password === null || ! Hash::check($password, $user->password))) {
            throw new AuthFlowException('Confirmez avec votre mot de passe pour supprimer le compte.', 'invalid_credentials', 422);
        }

        $project = $user->project;
        $deleted = ['files' => 0, 'documents' => 0];

        if ($withData) {
            File::query()->where('project_id', $project->id)->where('project_auth_user_id', $user->id)->get()
                ->each(function (File $file) use (&$deleted): void {
                    $this->files->delete($file);
                    $deleted['files']++;
                });
            $deleted['documents'] = $this->databases->deleteOwnedBy($project, $user->uuid);
        }

        DB::transaction(function () use ($user): void {
            $user->tokens()->delete();
            $user->passkeys()->delete();
            $user->identities()->delete();
            $user->delete();
        });

        if ($notify) {
            $this->mailer->send($user->email, AuthMail::notice($project, 'Compte supprimé', [
                'Votre compte et ses données ont été supprimés. Cette action est définitive.',
            ]));
        }

        return $deleted;
    }

    /** A disabled user cannot sign in; open sessions are closed at once. */
    public function disable(ProjectAuthUser $user): void
    {
        $user->forceFill(['disabled_at' => now()])->save();
        $user->tokens()->delete();
    }

    public function enable(ProjectAuthUser $user): void
    {
        $user->forceFill(['disabled_at' => null])->save();
    }

    private function assertAvailable(ProjectAuthUser $user, string $email): void
    {
        $taken = $user->project->authUsers()->where('email', $email)->whereKeyNot($user->getKey())->exists();
        if ($taken) {
            throw new AuthFlowException('Cette adresse est déjà utilisée par un autre compte.', 'email_taken', 422);
        }
    }
}
