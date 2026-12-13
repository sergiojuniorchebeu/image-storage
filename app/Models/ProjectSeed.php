<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * A JSON description of test users and documents, run from the console or
 * a server to put a project in a known state.
 *
 * @property int $id
 * @property int $project_id
 * @property string $name
 * @property string $content
 * @property Carbon|null $last_run_at
 * @property array<string, mixed>|null $last_result
 */
#[Fillable(['name', 'content'])]
class ProjectSeed extends Model
{
    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return HasMany<ProjectSeedItem, $this> */
    public function items(): HasMany
    {
        return $this->hasMany(ProjectSeedItem::class);
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['last_run_at' => 'datetime', 'last_result' => 'array'];
    }
}
