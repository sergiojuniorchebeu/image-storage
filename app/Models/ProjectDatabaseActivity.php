<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProjectDatabaseActivity extends Model
{
    protected $fillable = ['user_id', 'action', 'context'];

    protected function casts(): array
    {
        return ['context' => 'array'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<ProjectDatabase, $this> */
    public function database(): BelongsTo
    {
        return $this->belongsTo(ProjectDatabase::class, 'project_database_id');
    }
}
