<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * One invocation: status, duration, who called, console output.
 *
 * @property int $id
 * @property int $project_function_id
 * @property int $version
 * @property string $method
 * @property int $status
 * @property int $duration_ms
 * @property string|null $caller
 * @property string|null $error
 * @property string|null $logs
 */
#[Fillable(['version', 'method', 'status', 'duration_ms', 'caller', 'error', 'logs', 'created_at'])]
class ProjectFunctionRun extends Model
{
    public const UPDATED_AT = null;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }
}
