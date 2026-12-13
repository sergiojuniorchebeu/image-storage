<?php

namespace App\Services;

use App\Models\Project;
use App\Models\ProjectAuthUser;
use Illuminate\Validation\ValidationException;

/**
 * Roles of a project's end users. Only the console and servers (secret key)
 * change them; rules read them as `auth.roles` on every request, so a change
 * applies at once.
 */
class AuthRoleService
{
    public const PATTERN = '/^[a-z][a-z0-9_-]{0,31}$/';

    public const MAX = 20;

    /**
     * @param  list<string>  $roles
     * @param  list<string>  $defaults
     */
    public function define(Project $project, array $roles, array $defaults): void
    {
        $roles = $this->clean($roles, 'roles');
        if (count($roles) > self::MAX) {
            throw ValidationException::withMessages(['roles' => 'Au plus '.self::MAX.' rôles par projet.']);
        }

        $defaults = $this->clean($defaults, 'default_roles');
        $this->assertKnown($defaults, $roles, 'default_roles');

        // A role that disappears is taken away from everyone who had it.
        $removed = array_diff($project->roles(), $roles);
        if ($removed !== []) {
            $project->authUsers()->whereNotNull('roles')->get()->each(function (ProjectAuthUser $user) use ($removed): void {
                $kept = array_values(array_diff($user->roleList(), $removed));
                if ($kept !== $user->roleList()) {
                    $user->forceFill(['roles' => $kept])->save();
                }
            });
        }

        $project->forceFill(['auth_roles' => $roles, 'auth_default_roles' => $defaults])->save();
    }

    /** @param list<string> $roles */
    public function assign(ProjectAuthUser $user, array $roles): ProjectAuthUser
    {
        $roles = $this->clean($roles, 'roles');
        $this->assertKnown($roles, $user->project->roles(), 'roles');
        $user->forceFill(['roles' => $roles])->save();

        return $user;
    }

    /**
     * @param  list<mixed>  $roles
     * @return list<string>
     */
    private function clean(array $roles, string $field): array
    {
        $roles = array_values(array_unique(array_map(fn ($role) => mb_strtolower(trim((string) $role)), $roles)));

        foreach ($roles as $role) {
            if (! preg_match(self::PATTERN, $role)) {
                throw ValidationException::withMessages([$field => "« {$role} » n’est pas un nom de rôle valide (minuscules, chiffres, - et _, 32 caractères max)."]);
            }
        }

        return $roles;
    }

    /**
     * @param  list<string>  $roles
     * @param  list<string>  $known
     */
    private function assertKnown(array $roles, array $known, string $field): void
    {
        $unknown = array_diff($roles, $known);
        if ($unknown !== []) {
            throw ValidationException::withMessages([$field => 'Rôle inconnu : '.implode(', ', $unknown).'. Rôles du projet : '.implode(', ', $known).'.']);
        }
    }
}
