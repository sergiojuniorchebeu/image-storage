<?php

namespace App\Services\Functions;

use App\Jobs\RunTriggeredFunction;
use App\Models\File;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Models\ProjectFunction;
use Closure;
use Illuminate\Support\Facades\Log;

/**
 * Firebase-style background functions: a function bound to an event runs,
 * on the queue, each time it happens in the project.
 *
 * Writes made by a function (ctx.admin) fire events too, one level deeper;
 * past MAX_DEPTH they are dropped, so a function updating the collection it
 * listens to cannot loop forever.
 */
class FunctionTriggers
{
    public const EVENTS = [
        'db.created' => 'Document créé',
        'db.updated' => 'Document modifié',
        'db.deleted' => 'Document supprimé',
        'auth.user.created' => 'Utilisateur inscrit',
        'auth.user.deleted' => 'Utilisateur supprimé',
        'storage.file.uploaded' => 'Fichier envoyé',
        'storage.file.deleted' => 'Fichier supprimé',
        // Not an event of the project: run by FunctionScheduler on a cron expression.
        'schedule' => 'Planifiée (cron)',
    ];

    public const MAX_DEPTH = 3;

    /** Depth of the event being handled in this process (0 outside functions). */
    private static int $depth = 0;

    private static bool $muted = false;

    /**
     * Runs $callback with events emitted at the given depth.
     *
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    public static function atDepth(int $depth, Closure $callback): mixed
    {
        [$previous, self::$depth] = [self::$depth, $depth];

        try {
            return $callback();
        } finally {
            self::$depth = $previous;
        }
    }

    /**
     * Runs $callback without firing any trigger (seeders).
     *
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    public static function muted(Closure $callback): mixed
    {
        [$previous, self::$muted] = [self::$muted, true];

        try {
            return $callback();
        } finally {
            self::$muted = $previous;
        }
    }

    /**
     * @param  array<string, mixed>  $document  as the document store returns it
     * @param  array<string, mixed>|null  $before  the document before the write
     */
    public static function document(Project $project, string $type, string $collection, ?array $document, ?array $before = null, ?string $actor = null): void
    {
        $document ??= $before;

        self::emit($project, $type, [
            'collection' => $collection,
            'id' => $document['id'] ?? null,
            'owner' => $document['owner'] ?? null,
            'data' => $type === 'db.deleted' ? null : ($document['data'] ?? null),
            'before' => $before['data'] ?? null,
            'actor' => $actor,
        ], $collection);
    }

    public static function user(string $type, ProjectAuthUser $user): void
    {
        $project = $user->relationLoaded('project') ? $user->project : Project::query()->find($user->project_id);
        if ($project === null) {
            return;
        }

        self::emit($project, $type, ['user' => [
            'uid' => $user->uuid,
            'email' => $user->email,
            'name' => $user->name,
            'roles' => $user->roleList(),
            'email_verified' => $user->email_verified_at !== null,
        ]]);
    }

    public static function file(string $type, File $file): void
    {
        if ($file->project_id === null || ($project = Project::query()->find($file->project_id)) === null) {
            return;
        }

        self::emit($project, $type, ['file' => [
            'id' => $file->id,
            'name' => $file->original_name,
            'size' => $file->size,
            'type' => $file->mime_type,
            'url' => $type === 'storage.file.deleted' ? null : $file->url,
            'owner' => $file->project_auth_user_id === null ? null : ProjectAuthUser::query()->whereKey($file->project_auth_user_id)->value('uuid'),
        ]]);
    }

    /** @param array<string, mixed> $payload */
    private static function emit(Project $project, string $type, array $payload, ?string $collection = null): void
    {
        if (self::$muted || ! $project->isServiceEnabled('functions')) {
            return;
        }

        $functions = $project->functions()
            ->where('trigger', $type)
            ->when($collection !== null, fn ($query) => $query->where(fn ($query) => $query->whereNull('trigger_filter')->orWhere('trigger_filter', $collection)))
            ->get(['id', 'name']);
        if ($functions->isEmpty()) {
            return;
        }

        if (self::$depth >= self::MAX_DEPTH) {
            Log::warning("Cloudbase: {$type} ignoré dans le projet {$project->uuid}, chaîne de déclencheurs trop longue.");

            return;
        }

        $event = ['type' => $type, ...$payload, 'timestamp' => now()->toIso8601String()];
        $functions->each(fn (ProjectFunction $function) => RunTriggeredFunction::dispatch($function->id, $event, self::$depth + 1)->afterCommit());
    }
}
