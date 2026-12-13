<?php

namespace App\Http\Controllers;

use App\Models\Project;
use App\Models\ProjectSeed;
use App\Models\ProjectSeedItem;
use App\Services\ProjectContext;
use App\Services\ProjectSeeder;
use App\Services\SeedException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Seeders: test users and documents described in JSON, run in one click. */
class DashboardSeedController extends Controller
{
    public const TEMPLATE = <<<'JSON'
{
    "roles": ["admin", "editor"],
    "users": [
        { "ref": "ada", "email": "ada@example.com", "password": "motdepasse", "name": "Ada", "roles": ["admin"] },
        { "ref": "bob", "email": "bob@example.com", "password": "motdepasse", "name": "Bob", "roles": ["editor"] }
    ],
    "collections": {
        "articles": [
            { "owner": "@ada", "data": { "title": "Bienvenue", "published": true } },
            { "owner": "@bob", "data": { "title": "Brouillon", "published": false } }
        ]
    }
}
JSON;

    public function index(Request $request, ProjectContext $context): Response
    {
        $project = $context->current($request);
        $seeded = ProjectSeedItem::query()->whereIn('project_seed_id', $project->seeds()->pluck('id'))->where('kind', 'user')->pluck('item_id');

        return Inertia::render('dashboard/seeds', [
            'seeds' => $project->seeds()->withCount([
                'items as users_count' => fn ($query) => $query->where('kind', 'user'),
                'items as documents_count' => fn ($query) => $query->where('kind', 'document'),
            ])->latest('updated_at')->get(['id', 'name', 'content', 'last_run_at', 'last_result', 'updated_at']),
            'realUsers' => $project->authUsers()->whereNotIn('uuid', $seeded)->count(),
            'databaseEnabled' => $project->isServiceEnabled('database'),
            'roles' => $project->roles(),
            'template' => self::TEMPLATE,
        ]);
    }

    public function store(Request $request, ProjectContext $context, ProjectSeeder $seeder): RedirectResponse
    {
        $project = $context->current($request);
        $data = $request->validate([
            'id' => ['nullable', 'integer'],
            'name' => ['required', 'string', 'max:80'],
            'content' => ['required', 'string', 'max:2000000'],
        ]);

        $errors = $this->check($project, $seeder, $data['content']);
        if ($errors !== []) {
            return back()->withErrors(['content' => implode("\n", $errors)]);
        }

        $seed = isset($data['id']) ? $this->find($project, $data['id']) : $project->seeds()->make();
        if ($project->seeds()->where('name', $data['name'])->whereKeyNot($seed->id ?? 0)->exists()) {
            return back()->withErrors(['name' => 'Un seed porte déjà ce nom.']);
        }
        $seed->fill(['name' => $data['name'], 'content' => $data['content']])->save();

        return back()->with('success', "Seed « {$seed->name} » enregistré.");
    }

    public function run(Request $request, int $seed, ProjectContext $context, ProjectSeeder $seeder): RedirectResponse
    {
        $model = $this->find($context->current($request), $seed);

        try {
            if ($request->boolean('reset')) {
                $seeder->reset($model);
            }
            $result = $seeder->run($model);
        } catch (SeedException $exception) {
            return back()->withErrors(['content' => $exception->getMessage()]);
        }

        return back()->with('success', sprintf(
            'Seed exécuté : %d utilisateur(s) créé(s), %d mis à jour, %d document(s)%s.',
            $result['users_created'],
            $result['users_updated'],
            $result['documents'],
            $result['users_kept'] > 0 ? ", {$result['users_kept']} compte(s) réel(s) laissé(s) intact(s)" : '',
        ));
    }

    public function reset(Request $request, int $seed, ProjectContext $context, ProjectSeeder $seeder): RedirectResponse
    {
        $result = $seeder->reset($this->find($context->current($request), $seed));

        return back()->with('success', "Seed vidé : {$result['users']} utilisateur(s) et {$result['documents']} document(s) supprimés.");
    }

    public function destroy(Request $request, int $seed, ProjectContext $context): RedirectResponse
    {
        $model = $this->find($context->current($request), $seed);
        $model->delete();

        return back()->with('success', "Seed « {$model->name} » supprimé. Les données déjà créées restent dans le projet.");
    }

    /** The current project as a seed (no passwords). */
    public function export(Request $request, ProjectContext $context, ProjectSeeder $seeder): JsonResponse
    {
        $project = $context->current($request);
        $response = response()->json($seeder->export($project), options: JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        return $request->boolean('download')
            ? $response->header('Content-Disposition', "attachment; filename=\"seed-{$project->slug}.json\"")
            : $response;
    }

    /** @return list<string> */
    private function check(Project $project, ProjectSeeder $seeder, string $content): array
    {
        $decoded = json_decode($content, true);

        return json_last_error() === JSON_ERROR_NONE
            ? $seeder->validate($project, $decoded)
            : ['JSON invalide : '.json_last_error_msg().'.'];
    }

    private function find(Project $project, int $id): ProjectSeed
    {
        return $project->seeds()->findOrFail($id);
    }
}
