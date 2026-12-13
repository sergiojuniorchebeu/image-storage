<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $project_id
 * @property string $name
 * @property string $type
 * @property bool $named a server key created by name (not the default pair)
 * @property list<string>|null $scopes null: full access
 * @property string $key_prefix
 * @property string $key_hash
 * @property Carbon|null $last_used_at
 * @property Carbon|null $expires_at
 * @property Carbon|null $revoked_at
 * @property-read Project $project
 */
#[Fillable(['name', 'type', 'named', 'scopes', 'key_prefix', 'key_hash', 'encrypted_key', 'expires_at'])]
class ProjectApiKey extends Model
{
    protected $hidden = ['key_hash', 'encrypted_key'];

    /**
     * @return BelongsTo<Project, $this>
     */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return HasMany<ProjectApiKeyLog, $this> */
    public function logs(): HasMany
    {
        return $this->hasMany(ProjectApiKeyLog::class);
    }

    /** Whether the key may do what $scope covers; null: needs full access. */
    public function allows(?string $scope): bool
    {
        return $this->scopes === null || ($scope !== null && in_array($scope, $this->scopes, true));
    }

    public function isUsable(): bool
    {
        return $this->revoked_at === null
            && ($this->expires_at === null || $this->expires_at->isFuture())
            && $this->project->is_active
            && ! $this->project->user->is_suspended;
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'last_used_at' => 'datetime',
            'expires_at' => 'datetime',
            'revoked_at' => 'datetime',
            'named' => 'boolean',
            'scopes' => 'array',
        ];
    }
}
