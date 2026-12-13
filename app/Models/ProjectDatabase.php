<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

/**
 * @property int $id
 * @property string $uuid
 * @property int $project_id
 * @property string $name
 * @property string $engine
 * @property int $quota_bytes
 * @property int $used_bytes
 * @property-read Project $project
 */
#[Fillable(['name', 'engine', 'quota_bytes', 'used_bytes'])]
class ProjectDatabase extends Model
{
    protected static function booted(): void
    {
        static::creating(function (ProjectDatabase $database): void {
            $database->uuid ??= (string) Str::uuid();
        });
    }

    /**
     * @return BelongsTo<Project, $this>
     */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /**
     * @return HasMany<ProjectDatabaseCollection, $this>
     */
    public function collections(): HasMany
    {
        return $this->hasMany(ProjectDatabaseCollection::class);
    }

    /** @return HasMany<ProjectDatabaseMigration, $this> */
    public function migrations(): HasMany
    {
        return $this->hasMany(ProjectDatabaseMigration::class);
    }

    /** @return HasMany<ProjectDatabaseActivity, $this> */
    public function activities(): HasMany
    {
        return $this->hasMany(ProjectDatabaseActivity::class);
    }

    public function getRouteKeyName(): string
    {
        return 'uuid';
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['quota_bytes' => 'integer', 'used_bytes' => 'integer'];
    }
}
