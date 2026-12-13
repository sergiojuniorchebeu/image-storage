<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * A value a project's functions read as an environment variable. Encrypted
 * at rest with APP_KEY and never sent back to the console.
 *
 * @property int $id
 * @property int $project_id
 * @property string $name
 * @property string $value
 */
#[Fillable(['name', 'value'])]
class ProjectSecret extends Model
{
    protected $hidden = ['value'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['value' => 'encrypted'];
    }
}
