<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['name', 'slug'])]
class ProjectDatabaseCollection extends Model
{
    /** @return BelongsTo<ProjectDatabase, $this> */
    public function database(): BelongsTo
    {
        return $this->belongsTo(ProjectDatabase::class, 'project_database_id');
    }
}
