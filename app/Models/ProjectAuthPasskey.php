<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * @property int $id
 * @property string $uuid
 * @property int $project_id
 * @property int $project_auth_user_id
 * @property string $credential_id base64url
 * @property string|null $name
 * @property string $record serialized WebAuthn credential record (public key, counter…)
 * @property list<string>|null $transports
 * @property string|null $aaguid
 * @property bool $backed_up
 * @property Carbon|null $last_used_at
 */
#[Fillable(['project_id', 'credential_id', 'name', 'record', 'transports', 'aaguid', 'backed_up', 'last_used_at'])]
class ProjectAuthPasskey extends Model
{
    protected $hidden = ['record'];

    protected static function booted(): void
    {
        static::creating(function (ProjectAuthPasskey $passkey): void {
            $passkey->uuid ??= (string) Str::uuid();
        });
    }

    /** @return BelongsTo<ProjectAuthUser, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(ProjectAuthUser::class, 'project_auth_user_id');
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'transports' => 'array',
            'backed_up' => 'boolean',
            'last_used_at' => 'datetime',
        ];
    }
}
