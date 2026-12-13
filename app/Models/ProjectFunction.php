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
 * @property string $code
 * @property string $access key | user | public
 * @property string|null $trigger null for HTTP functions, else an event (FunctionTriggers::EVENTS)
 * @property string|null $trigger_filter collection a db.* trigger listens to (null: all)
 * @property int|null $timeout seconds
 * @property int $version
 * @property Carbon|null $deployed_at
 * @property-read Project $project
 */
#[Fillable(['name', 'code', 'access', 'trigger', 'trigger_filter', 'timeout'])]
class ProjectFunction extends Model
{
    public const ACCESS = ['key', 'user', 'public'];

    public function isTriggered(): bool
    {
        return $this->trigger !== null;
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return HasMany<ProjectFunctionRun, $this> */
    public function runs(): HasMany
    {
        return $this->hasMany(ProjectFunctionRun::class);
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['deployed_at' => 'datetime'];
    }
}
