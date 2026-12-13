<?php

namespace App\Models;

use App\Services\Functions\FunctionTriggers;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Laravel\Sanctum\HasApiTokens;

/** @property int $id
 * @property string $uuid
 * @property int $project_id
 * @property string $email
 * @property string|null $name
 * @property Carbon|null $email_verified_at
 * @property string|null $password
 * @property Carbon|null $last_sign_in_at
 * @property string|null $last_sign_in_provider
 * @property list<string>|null $roles set by the console or a server, never by the user
 * @property string|null $pending_email address waiting for its confirmation code
 * @property Carbon|null $disabled_at set from the console: sign-in refused
 * @property-read Project $project
 */
#[Fillable(['email', 'name', 'password'])]
class ProjectAuthUser extends Model
{
    use HasApiTokens;

    protected $hidden = ['password'];

    protected static function booted(): void
    {
        static::creating(function (ProjectAuthUser $user): void {
            $user->uuid ??= (string) Str::uuid();
            // Every way of signing up gets the project's default roles.
            $user->roles ??= Project::query()->find($user->project_id)?->defaultRoles() ?? [];
        });

        // Every sign-up path (password, code, passkey, OAuth, console) ends here.
        static::created(fn (ProjectAuthUser $user) => FunctionTriggers::user('auth.user.created', $user));
        static::deleted(fn (ProjectAuthUser $user) => FunctionTriggers::user('auth.user.deleted', $user));
    }

    /** One canonical form for every sign-in method: trimmed and lowercase. */
    public static function normalizeEmail(string $email): string
    {
        return mb_strtolower(trim($email));
    }

    protected function email(): Attribute
    {
        return Attribute::make(set: fn (string $value) => self::normalizeEmail($value));
    }

    /** @return list<string> */
    public function roleList(): array
    {
        return array_values($this->roles ?? []);
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return HasMany<ProjectAuthPasskey, $this> */
    public function passkeys(): HasMany
    {
        return $this->hasMany(ProjectAuthPasskey::class);
    }

    /** @return HasMany<ProjectAuthIdentity, $this> */
    public function identities(): HasMany
    {
        return $this->hasMany(ProjectAuthIdentity::class);
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'last_sign_in_at' => 'datetime',
            'disabled_at' => 'datetime',
            'roles' => 'array',
            'password' => 'hashed',
        ];
    }
}
