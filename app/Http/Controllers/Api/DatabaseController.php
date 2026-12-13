<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectDatabase;
use App\Models\ProjectDatabaseCollection;
use App\Services\ProjectDatabaseService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use RuntimeException;

class DatabaseController extends Controller
{
    public function __construct(private readonly ProjectDatabaseService $databaseService) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json([
            'data' => $this->project($request)->databases()->with('collections')->get(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'engine' => ['required', 'in:sqlite,collections'],
        ]);

        try {
            $database = $this->databaseService->create($this->project($request), $data['name'], $data['engine']);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }

        return response()->json(['data' => $database], 201);
    }

    public function createCollection(Request $request, ProjectDatabase $database): JsonResponse
    {
        $this->ensureDatabaseBelongsToProject($request, $database);
        $this->ensureCollectionsEngine($database);
        $data = $request->validate(['name' => ['required', 'string', 'max:80']]);
        $slug = Str::slug($data['name']);

        if ($slug === '' || $database->collections()->where('slug', $slug)->exists()) {
            return response()->json(['message' => 'Le nom de collection est invalide ou déjà utilisé.'], 422);
        }

        $collection = $this->databaseService->createCollection($database, $data['name'], $slug);

        return response()->json(['data' => $collection], 201);
    }

    public function records(Request $request, ProjectDatabase $database, ProjectDatabaseCollection $collection): JsonResponse
    {
        $this->ensureCollectionBelongsToDatabase($request, $database, $collection);
        $this->ensureCollectionsEngine($database);

        return response()->json($this->databaseService->recordsPage($database, $collection, $request->integer('page', 1), $request->integer('per_page', 20), (string) $request->query('search', '')));
    }

    public function insert(Request $request, ProjectDatabase $database, ProjectDatabaseCollection $collection): JsonResponse
    {
        $this->ensureCollectionBelongsToDatabase($request, $database, $collection);
        $this->ensureCollectionsEngine($database);
        $data = $request->validate(['data' => ['required', 'array']]);

        try {
            $record = $this->databaseService->insert($database, $collection, $data['data']);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }

        return response()->json(['data' => $record], 201);
    }

    public function destroy(Request $request, ProjectDatabase $database, ProjectDatabaseCollection $collection, string $record): JsonResponse
    {
        $this->ensureCollectionBelongsToDatabase($request, $database, $collection);
        $this->ensureCollectionsEngine($database);

        if (! $this->databaseService->delete($database, $collection, $record)) {
            abort(404);
        }

        return response()->json(status: 204);
    }

    public function update(Request $request, ProjectDatabase $database, ProjectDatabaseCollection $collection, string $record): JsonResponse
    {
        $this->ensureCollectionBelongsToDatabase($request, $database, $collection);
        $this->ensureCollectionsEngine($database);
        $data = $request->validate(['data' => ['required', 'array']]);
        try {
            if (! $this->databaseService->updateRecord($database, $collection, $record, $data['data'])) {
                abort(404);
            }
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }

        return response()->json(['message' => 'Document modifié.']);
    }

    public function tableRows(Request $request, ProjectDatabase $database, string $table): JsonResponse
    {
        $this->ensureDatabaseBelongsToProject($request, $database);
        if ($database->engine !== 'sqlite') {
            abort(422, 'Cette base n’est pas en mode SQLite.');
        }
        try {
            return response()->json($this->databaseService->browseTable($database, $table, $request->integer('page', 1), $request->integer('per_page', 20), (string) $request->query('search', '')));
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function updateTableRow(Request $request, ProjectDatabase $database, string $table, string $record): JsonResponse
    {
        $this->ensureDatabaseBelongsToProject($request, $database);
        $data = $request->validate(['data' => ['required', 'array']]);
        try {
            if (! $this->databaseService->updateTableRow($database, $table, $record, $data['data'])) {
                abort(404);
            }
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }

        return response()->json(['message' => 'Ligne modifiée.']);
    }

    public function destroyTableRow(Request $request, ProjectDatabase $database, string $table, string $record): JsonResponse
    {
        $this->ensureDatabaseBelongsToProject($request, $database);
        if (! $this->databaseService->deleteTableRow($database, $table, $record)) {
            abort(404);
        }

        return response()->json(status: 204);
    }

    private function project(Request $request): Project
    {
        /** @var Project $project */
        $project = $request->attributes->get('project');

        return $project;
    }

    private function ensureDatabaseBelongsToProject(Request $request, ProjectDatabase $database): void
    {
        if ($database->project_id !== $this->project($request)->id) {
            abort(404);
        }
    }

    private function ensureCollectionBelongsToDatabase(Request $request, ProjectDatabase $database, ProjectDatabaseCollection $collection): void
    {
        $this->ensureDatabaseBelongsToProject($request, $database);

        if ($collection->project_database_id !== $database->id) {
            abort(404);
        }
    }

    private function ensureCollectionsEngine(ProjectDatabase $database): void
    {
        if ($database->engine !== 'collections') {
            abort(422, 'Cette base est en mode SQLite. Les endpoints Collections JSON ne lui sont pas applicables.');
        }
    }
}
