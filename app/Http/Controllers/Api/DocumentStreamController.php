<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectDocumentChange;
use App\Services\ClientAccess;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Realtime, like Firestore's onSnapshot: GET /db/{collection}/stream answers
 * with Server-Sent Events, one "change" per write the caller may read under
 * the project rules.
 *
 * A connection lasts a limited time, then the client reconnects with
 * Last-Event-ID (EventSource and the SDKs do it on their own) and nothing is
 * missed in between. Changes are kept a day.
 */
class DocumentStreamController extends Controller
{
    public function __invoke(Request $request, string $collection): StreamedResponse
    {
        /** @var Project $project */
        $project = $request->attributes->get('project');
        $access = $request->attributes->get('access') ?? ClientAccess::server();

        // Nothing could ever be read here: refuse now rather than stream nothing.
        $access->readable([], $collection, fn () => []);

        $since = $request->header('Last-Event-ID') ?? $request->query('since');
        $cursor = is_numeric($since)
            ? (int) $since
            : (int) ProjectDocumentChange::query()->where('project_id', $project->id)->max('id');

        $duration = (int) config('baas.realtime.connection_seconds');
        $interval = max(50, (int) config('baas.realtime.poll_ms'));

        return response()->stream(function () use ($project, $collection, $access, $cursor, $duration, $interval): void {
            $send = function (string $frame): void {
                echo $frame;
                if (ob_get_level() > 0) {
                    ob_flush();
                }
                flush();
            };

            $send("retry: 1000\nevent: ready\ndata: ".json_encode(['cursor' => $cursor])."\n\n");
            $deadline = microtime(true) + $duration;
            $heartbeat = microtime(true) + 15;

            do {
                $changes = ProjectDocumentChange::query()
                    ->where('project_id', $project->id)
                    ->where('collection', $collection)
                    ->where('id', '>', $cursor)
                    ->orderBy('id')
                    ->limit(200)
                    ->get();

                foreach ($changes as $change) {
                    $cursor = $change->id;
                    if (! $access->allows('read', $collection, $this->resource($change))) {
                        continue;
                    }
                    $send("id: {$change->id}\nevent: change\ndata: ".json_encode([
                        'type' => $change->type,
                        'collection' => $collection,
                        'id' => $change->document_id,
                        'document' => $change->document,
                        'at' => $change->created_at?->toIso8601String(),
                    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)."\n\n");
                }

                // Moves the reconnection cursor past changes this caller may not see.
                if ($changes->isNotEmpty()) {
                    $send("id: {$cursor}\n\n");
                }
                if (microtime(true) >= $heartbeat) {
                    $send(": ping\n\n");
                    $heartbeat = microtime(true) + 15;
                }
                if (connection_aborted() || microtime(true) >= $deadline) {
                    break;
                }
                if ($changes->count() < 200) {
                    usleep($interval * 1000);
                }
            } while (true);
        }, 200, [
            'Content-Type' => 'text/event-stream',
            'Cache-Control' => 'no-cache, no-transform',
            'X-Accel-Buffering' => 'no',
            'Connection' => 'keep-alive',
        ]);
    }

    /**
     * What the read rule sees: the document after the change (its last version for a delete).
     *
     * @return array<string, mixed>
     */
    private function resource(ProjectDocumentChange $change): array
    {
        $document = $change->document ?? [];

        return [
            'id' => $change->document_id,
            'owner' => $change->owner,
            'data' => $document['data'] ?? [],
            'created_at' => $document['created_at'] ?? null,
            'updated_at' => $document['updated_at'] ?? null,
        ];
    }
}
