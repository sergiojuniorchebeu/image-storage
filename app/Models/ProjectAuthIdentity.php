<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $project_id
 * @property int $project_auth_user_id
 * @property string $provider
 * @property string $provider_user_id
 * @property string|null $email
 * @property string|null $avatar_url
 * @property Carbon|null $last_used_at
 */
#[Fillable(['project_id', 'provider', 'provider_user_id', 'email', 'avatar_url', 'last_used_at'])]
class ProjectAuthIdentity extends Model
{
    /** @return BelongsTo<ProjectAuthUser, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(ProjectAuthUser::class, 'project_auth_user_id');
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['last_used_at' => 'datetime'];
    }
}
