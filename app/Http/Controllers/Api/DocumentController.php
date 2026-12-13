<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Services\ClientAccess;
use App\Services\Documents\DocumentStore;
use App\Services\ProjectDatabaseService;
use App\Services\Realtime\DocumentEvents;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

/**
 * Firestore-like documents: /db/{collection}/documents, on the project's
 * Collections base or its SQL base (one table per collection, created on
 * first write). Apps (project key, plus a session once signed in) follow the
 * project rules; servers (secret key) see everything.
 */
class DocumentController extends Controller
{
    public function __construct(private readonly ProjectDatabaseService $databases) {}

    public function index(Request $request, string $collection): JsonResponse
    {
        [$store, $access] = $this->context($request);
        $perPage = $request->integer('per_page', 20);

        if (! $store->exists($collection) || ($access->ownerOnly($collection) && $access->user === null)) {
            $access->readable([], $collection, fn () => []);

            return response()->json(['data' => [], 'meta' => ['page' => 1, 'per_page' => $perPage, 'total' => 0, 'last_page' => 1]]);
        }

        $page = $store->page($collection, $this->owner($access, $collection), $request->integer('page', 1), $perPage);
        $page['data'] = $access->readable($page['data'], $collection, $this->resource(...));

        return response()->json($page);
    }

    public function store(Request $request, string $collection): JsonResponse
    {
        [$store, $access] = $this->context($request);
        $data = $this->payload($request);
        $access->authorize('create', $collection, null, ['data' => $data]);

        try {
            $document = $store->insert($collection, $data, $access->user?->uuid);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage(), 'code' => 'invalid_document'], 422);
        }
        DocumentEvents::changed($request->attributes->get('project'), 'created', $collection, $document, actor: $this->actor($access));

        return response()->json(['data' => $document], 201);
    }

    public function show(Request $request, string $collection, string $document): JsonResponse
    {
        [$store, $access] = $this->context($request);
        $found = $this->find($store, $collection, $document, $access);
        $access->authorize('read', $collection, $this->resource($found));

        return response()->json(['data' => $found]);
    }

    /** Merges the given fields into the document. */
    public function update(Request $request, string $collection, string $document): JsonResponse
    {
        return $this->write($request, $collection, $document, merge: true);
    }

    /** Replaces the whole document. */
    public function replace(Request $request, string $collection, string $document): JsonResponse
    {
        return $this->write($request, $collection, $document, merge: false);
    }

    public function destroy(Request $request, string $collection, string $document): JsonResponse
    {
        [$store, $access] = $this->context($request);
        $before = $this->find($store, $collection, $document, $access);
        $access->authorize('delete', $collection, $this->resource($before));
        $store->delete($collection, $document);
        DocumentEvents::changed($request->attributes->get('project'), 'deleted', $collection, null, $before, $this->actor($access));

        return response()->json(status: 204);
    }

    private function write(Request $request, string $collection, string $id, bool $merge): JsonResponse
    {
        [$store, $access] = $this->context($request);
        $current = $this->find($store, $collection, $id, $access);
        $data = $merge ? [...$current['data'], ...$this->payload($request)] : $this->payload($request);
        $access->authorize('update', $collection, $this->resource($current), ['data' => $data]);

        try {
            $store->replace($collection, $id, $data);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage(), 'code' => 'invalid_document'], 422);
        }

        $document = $this->find($store, $collection, $id, $access);
        DocumentEvents::changed($request->attributes->get('project'), 'updated', $collection, $document, $current, $this->actor($access));

        return response()->json(['data' => $document]);
    }

    /** Who made the change, as events report it: the user's uid, or "server". */
    private function actor(ClientAccess $access): string
    {
        return $access->isServer() ? 'server' : ($access->user->uuid ?? 'anonymous');
    }

    /** @return array<string, mixed> */
    private function find(DocumentStore $store, string $collection, string $id, ClientAccess $access): array
    {
        try {
            $document = $store->find($collection, $id, $this->owner($access, $collection));
        } catch (RuntimeException) {
            $document = null;
        }

        return $document ?? abort(response()->json(['message' => 'Document introuvable.', 'code' => 'not_found'], 404));
    }

    /** @return array{0: DocumentStore, 1: ClientAccess} */
    private function context(Request $request): array
    {
        /** @var Project $project */
        $project = $request->attributes->get('project');

        return [$this->databases->documentStore($project), $request->attributes->get('access') ?? ClientAccess::server()];
    }

    /** Owner to limit lookups to, when the read rule only ever allows one's own data. */
    private function owner(ClientAccess $access, string $collection): ?string
    {
        return $access->ownerOnly($collection) ? ($access->user->uuid ?? '') : null;
    }

    /**
     * What rules see as `resource`.
     *
     * @param  array<string, mixed>  $document
     * @return array<string, mixed>
     */
    private function resource(array $document): array
    {
        return [
            'id' => $document['id'],
            'owner' => $document['owner'] ?? null,
            'data' => $document['data'],
            'created_at' => $document['created_at'] ?? null,
            'updated_at' => $document['updated_at'] ?? null,
        ];
    }

    /** @return array<string, mixed> */
    private function payload(Request $request): array
    {
        $data = $request->validate(['data' => ['required', 'array']])['data'];

        if (array_is_list($data)) {
            abort(response()->json(['message' => 'Un document doit être un objet JSON.', 'code' => 'invalid_document'], 422));
        }

        return $data;
    }
}
