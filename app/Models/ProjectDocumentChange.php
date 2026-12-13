<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property int $id the realtime cursor
 * @property int $project_id
 * @property string $collection
 * @property string $document_id
 * @property string $type created | updated | deleted
 * @property string|null $owner
 * @property array<string, mixed>|null $document
 * @property Carbon|null $created_at
 */
class ProjectDocumentChange extends Model
{
    public const UPDATED_AT = null;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['document' => 'array', 'created_at' => 'datetime'];
    }
}
