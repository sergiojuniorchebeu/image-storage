<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $project_id
 * @property string $provider
 * @property bool $enabled
 * @property array<string, mixed>|null $settings
 * @property array<string, mixed>|null $secrets
 */
#[Fillable(['provider', 'enabled', 'settings', 'secrets'])]
class ProjectAuthProvider extends Model
{
    protected $hidden = ['secrets'];

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** A setting with its default from config('baas.auth_providers'). */
    public function setting(string $key): mixed
    {
        return $this->settings[$key] ?? config("baas.auth_providers.{$this->provider}.settings.{$key}");
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'enabled' => 'boolean',
            'settings' => 'array',
            'secrets' => 'encrypted:array',
        ];
    }
}
