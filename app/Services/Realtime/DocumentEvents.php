<?php

namespace App\Services\Realtime;

use App\Models\Project;
use App\Models\ProjectDocumentChange;
use App\Services\Functions\FunctionTriggers;

/**
 * The one place a document write is announced: to apps listening in
 * realtime, and to the functions bound to it.
 */
class DocumentEvents
{
    /**
     * @param  string  $type  created | updated | deleted
     * @param  array<string, mixed>|null  $document  as the document store returns it (null when deleted)
     * @param  array<string, mixed>|null  $before
     */
    public static function changed(Project $project, string $type, string $collection, ?array $document, ?array $before = null, ?string $actor = null): void
    {
        $current = $document ?? $before;
        if (($current['id'] ?? null) === null) {
            return;
        }

        ProjectDocumentChange::query()->create([
            'project_id' => $project->id,
            'collection' => $collection,
            'document_id' => (string) $current['id'],
            'type' => $type,
            'owner' => $current['owner'] ?? null,
            // A deletion keeps the last version: read rules are checked on it.
            'document' => $current,
        ]);

        FunctionTriggers::document($project, "db.{$type}", $collection, $document, $before, $actor);
    }
}
