<?php

namespace App\Http\Controllers;

use App\Models\ProjectDatabase;
use App\Models\ProjectDatabaseCollection;
use App\Services\ProjectContext;
use App\Services\ProjectDatabaseService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class DashboardDatabaseController extends Controller
{
    public function store(Request $request, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);

        if (! $project->isServiceEnabled('database')) {
            return back()->with('error', 'Activez le service Database avant de créer une base.');
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'engine' => ['required', 'in:sqlite,collections'],
        ]);

        try {
            $databases->create($project, $data['name'], $data['engine']);
        } catch (RuntimeException $exception) {
            return back()->with('error', $exception->getMessage());
        }

        return back()->with('success', 'Base de données créée.');
    }

    public function query(Request $request, ProjectDatabase $database, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id, 404);
        abort_unless($database->engine === 'sqlite', 422, 'L’espace SQL est disponible uniquement pour les bases SQLite.');
        $data = $request->validate(['sql' => ['required', 'string', 'max:10000']]);

        try {
            $result = $databases->executeSql($database, $data['sql']);
        } catch (\Throwable $exception) {
            return back()->with('error', $exception->getMessage());
        }

        $this->audit($database, $request, 'sql.executed', ['statement' => strtok(trim($data['sql']), " \t\n")]);

        $summary = $result['kind'] === 'rows'
            ? count($result['rows'] ?? []).' ligne(s) renvoyée(s).'
            : ($result['affected'] ?? 0).' ligne(s) affectée(s).';

        return back()->with([
            'success' => "Requête exécutée · {$summary}",
            'database_query' => ['database_uuid' => $database->uuid, 'sql' => $data['sql'], 'result' => $result],
        ]);
    }

    public function storeCollection(Request $request, ProjectDatabase $database, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id && $database->engine === 'collections', 404);
        $data = $request->validate(['name' => ['required', 'string', 'max:80']]);
        $slug = Str::slug($data['name']);

        if ($slug === '' || $database->collections()->where('slug', $slug)->exists()) {
            return back()->with('error', 'Le nom de collection est invalide ou déjà utilisé.');
        }

        $databases->createCollection($database, $data['name'], $slug);
        $this->audit($database, $request, 'collection.created', ['collection' => $slug]);

        return back()->with('success', 'Collection créée.');
    }

    public function storeDocument(Request $request, ProjectDatabase $database, ProjectDatabaseCollection $collection, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id && $database->engine === 'collections' && $collection->project_database_id === $database->id, 404);
        $data = $request->validate(['document' => ['required', 'string', 'max:100000']]);

        try {
            $document = json_decode($data['document'], true, 512, JSON_THROW_ON_ERROR);
            if (! is_array($document) || array_is_list($document)) {
                throw new RuntimeException('Un document JSON doit être un objet.');
            }
            $record = $databases->insert($database, $collection, $document);
        } catch (\Throwable $exception) {
            return back()->with('error', 'Document JSON invalide : '.$exception->getMessage());
        }

        $this->audit($database, $request, 'document.created', ['collection' => $collection->slug, 'record_id' => $record['id']]);

        return back()->with('success', 'Document ajouté.');
    }

    public function updateDocument(Request $request, ProjectDatabase $database, ProjectDatabaseCollection $collection, string $record, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id && $database->engine === 'collections' && $collection->project_database_id === $database->id, 404);
        $data = $request->validate(['document' => ['required', 'string', 'max:100000']]);
        try {
            $document = json_decode($data['document'], true, 512, JSON_THROW_ON_ERROR);
            if (! is_array($document) || array_is_list($document) || ! $databases->updateRecord($database, $collection, $record, $document)) {
                abort(404);
            }
        } catch (\Throwable $exception) {
            return back()->with('error', 'Document JSON invalide : '.$exception->getMessage());
        }
        $this->audit($database, $request, 'document.updated', ['collection' => $collection->slug, 'record_id' => $record]);

        return back()->with('success', 'Document modifié.');
    }

    public function destroyDocument(Request $request, ProjectDatabase $database, ProjectDatabaseCollection $collection, string $record, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id && $database->engine === 'collections' && $collection->project_database_id === $database->id, 404);
        abort_unless($databases->delete($database, $collection, $record), 404);
        $this->audit($database, $request, 'document.deleted', ['collection' => $collection->slug, 'record_id' => $record]);

        return back()->with('success', 'Document supprimé.');
    }

    public function seed(Request $request, ProjectDatabase $database, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id, 404);
        abort_unless($database->engine === 'sqlite', 422);
        $data = $request->validate(['seed' => ['required', 'string', 'max:100000']]);

        try {
            $seed = json_decode($data['seed'], true, 512, JSON_THROW_ON_ERROR);
            if (! is_array($seed)) {
                throw new RuntimeException('Le seed doit être une liste JSON.');
            }
            $count = $databases->seed($database, $seed);
        } catch (\Throwable $exception) {
            return back()->with('error', 'Seed invalide : '.$exception->getMessage());
        }

        return back()->with('success', "{$count} ligne(s) ajoutée(s) par le seed.");
    }

    public function migration(Request $request, ProjectDatabase $database, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id && $database->engine === 'sqlite', 404);
        $data = $request->validate(['name' => ['required', 'string', 'max:120'], 'sql' => ['required', 'string', 'max:50000']]);
        try {
            $migration = $databases->applyMigration($database, $data['name'], $data['sql']);
        } catch (\Throwable $exception) {
            return back()->with('error', $exception->getMessage());
        }
        $this->audit($database, $request, 'migration.applied', ['name' => $migration->name]);

        return back()->with('success', "Migration {$migration->name} appliquée.");
    }

    public function rows(Request $request, ProjectDatabase $database, string $table, ProjectContext $context, ProjectDatabaseService $databases): JsonResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id && $database->engine === 'sqlite', 404);
        try {
            return response()->json($databases->browseTable($database, $table, $request->integer('page', 1), 20, (string) $request->query('search', '')));
        } catch (\Throwable $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function documents(Request $request, ProjectDatabase $database, ProjectDatabaseCollection $collection, ProjectContext $context, ProjectDatabaseService $databases): JsonResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id && $database->engine === 'collections' && $collection->project_database_id === $database->id, 404);

        return response()->json($databases->recordsPage($database, $collection, $request->integer('page', 1), 20, (string) $request->query('search', '')));
    }

    public function updateRow(Request $request, ProjectDatabase $database, string $table, string $record, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id && $database->engine === 'sqlite', 404);
        $data = $request->validate(['data' => ['required', 'string', 'max:100000']]);
        try {
            $row = json_decode($data['data'], true, 512, JSON_THROW_ON_ERROR);
            if (! is_array($row) || array_is_list($row) || ! $databases->updateTableRow($database, $table, $record, $row)) {
                abort(404);
            }
        } catch (\Throwable $exception) {
            return back()->with('error', 'Modification impossible : '.$exception->getMessage());
        }
        $this->audit($database, $request, 'row.updated', ['table' => $table, 'record' => $record]);

        return back()->with('success', 'Ligne modifiée.');
    }

    public function destroyRow(Request $request, ProjectDatabase $database, string $table, string $record, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id && $database->engine === 'sqlite', 404);
        abort_unless($databases->deleteTableRow($database, $table, $record), 404);
        $this->audit($database, $request, 'row.deleted', ['table' => $table, 'record' => $record]);

        return back()->with('success', 'Ligne supprimée.');
    }

    public function download(Request $request, ProjectDatabase $database, ProjectContext $context, ProjectDatabaseService $databases): BinaryFileResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id, 404);
        $path = $databases->databasePath($database);
        abort_unless(is_file($path), 404);
        $this->audit($database, $request, 'backup.downloaded');

        return response()->download($path, Str::slug($database->name).'.sqlite', ['Content-Type' => 'application/vnd.sqlite3']);
    }

    public function restore(Request $request, ProjectDatabase $database, ProjectContext $context, ProjectDatabaseService $databases): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless($project !== null && $database->project_id === $project->id, 404);
        $data = $request->validate(['database_file' => ['required', 'file', 'max:'.max(1, (int) floor($database->quota_bytes / 1024))]]);
        try {
            $databases->restore($database, $data['database_file']);
        } catch (\Throwable $exception) {
            return back()->with('error', 'Restauration impossible : '.$exception->getMessage());
        }
        $this->audit($database, $request, 'backup.restored');

        return back()->with('success', 'Base restaurée avec succès.');
    }

    public function index(Request $request, ProjectContext $context, ProjectDatabaseService $databases): Response
    {
        $project = $context->current($request);

        return Inertia::render('dashboard/databases', [
            'enabled' => $project->isServiceEnabled('database'),
            'access' => $project->service('database')->accessForConsole(),
            'databases' => $project->databases()->with(['collections', 'migrations' => fn ($query) => $query->latest('executed_at')->limit(10), 'activities' => fn ($query) => $query->with('user:id,name')->latest()->limit(30)])->get()->map(function (ProjectDatabase $database) use ($databases): ProjectDatabase {
                $tables = $database->engine === 'sqlite' ? $databases->tables($database) : [];
                $database->setAttribute('tables', array_map(function (array $table) use ($database, $databases): array {
                    $table['rows'] = $databases->previewTable($database, $table['name']);
                    $table['count'] = $databases->browseTable($database, $table['name'], 1, 1, '')['total'];

                    return $table;
                }, $tables));
                if ($database->engine === 'collections') {
                    $database->collections->each(function (ProjectDatabaseCollection $collection) use ($database, $databases): void {
                        $collection->setAttribute('records', $databases->records($database, $collection, 20));
                        $collection->setAttribute('count', $databases->recordsPage($database, $collection, 1, 1, '')['meta']['total']);
                    });
                }

                return $database;
            }),
            'limit' => config('baas.free_database_limit'),
            'quotaBytes' => config('baas.free_database_quota_bytes'),
        ]);
    }

    private function audit(ProjectDatabase $database, Request $request, string $action, array $context = []): void
    {
        $database->activities()->create(['user_id' => $request->user()->id, 'action' => $action, 'context' => $context]);
    }
}
