<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProjectDatabaseMigration extends Model
{
    protected $fillable = ['name', 'checksum', 'executed_at'];

    protected function casts(): array
    {
        return ['executed_at' => 'datetime'];
    }

    /** @return BelongsTo<ProjectDatabase, $this> */
    public function database(): BelongsTo
    {
        return $this->belongsTo(ProjectDatabase::class, 'project_database_id');
    }
}
