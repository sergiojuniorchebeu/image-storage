<?php

namespace App\Http\Controllers;

use App\Models\Project;
use App\Services\ProjectContext;
use DateTimeZone;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class ProjectController extends Controller
{
    public function projects(Request $request): Response
    {
        return Inertia::render('projects', [
            'projects' => $request->user()->projects()
                ->oldest()
                ->withCount(['files', 'authUsers', 'databases'])
                ->withSum('files', 'size')
                ->with(['services' => fn ($query) => $query->whereNotNull('enabled_at')])
                ->get()
                ->map(fn (Project $project) => [
                    ...$project->only(['id', 'uuid', 'name', 'slug', 'plan', 'storage_quota_bytes', 'created_at', 'updated_at']),
                    'enabled_services' => $project->services->pluck('service')->values(),
                    'files_count' => $project->files_count,
                    'storage_used_bytes' => (int) ($project->files_sum_size ?? 0),
                    'auth_users_count' => $project->auth_users_count,
                    'databases_count' => $project->databases_count,
                ]),
            'limits' => [
                'databases' => config('baas.free_database_limit'),
            ],
            'lastProjectId' => $request->user()->last_project_id,
            'projectLimit' => config('baas.free_project_limit'),
        ]);
    }

    public function index(Request $request, ProjectContext $context): Response
    {
        return Inertia::render('dashboard/project', [
            'project' => $context->current($request)?->only(['uuid', 'name', 'slug', 'plan', 'allowed_origins', 'timezone', 'created_at']),
            'timezones' => DateTimeZone::listIdentifiers(),
            'projectLimit' => config('baas.free_project_limit'),
            'projectsCount' => $request->user()->projects()->count(),
        ]);
    }

    public function store(Request $request, ProjectContext $context): RedirectResponse
    {
        $user = $request->user();

        if ($user->projects()->count() >= config('baas.free_project_limit')) {
            return back()->with('error', 'La limite de projets de votre offre gratuite est atteinte.');
        }

        $data = $request->validate(['name' => ['required', 'string', 'max:80']]);
        $project = $user->projects()->create([
            'name' => $data['name'],
            'slug' => $this->uniqueSlug($data['name']),
            'plan' => 'free',
            'timezone' => config('baas.functions.default_timezone'),
            'storage_quota_bytes' => 5 * 1024 * 1024,
        ]);
        $context->select($request, $project);

        return redirect()->route('dashboard')->with('success', 'Projet créé et sélectionné.');
    }

    public function select(Request $request, Project $project, ProjectContext $context): RedirectResponse
    {
        $context->select($request, $project);

        return $request->boolean('open')
            ? redirect()->route('dashboard')
            : back()->with('success', "Projet {$project->name} sélectionné.");
    }

    public function update(Request $request, Project $project): RedirectResponse
    {
        abort_unless($project->user_id === $request->user()->id, 404);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'slug' => ['required', 'alpha_dash', 'max:80', Rule::unique('projects', 'slug')->ignore($project->id)],
            'allowed_origins' => ['nullable', 'string', 'max:4000'],
            'timezone' => ['nullable', 'timezone:all'],
        ]);

        $origins = collect(preg_split('/[\r\n,]+/', $data['allowed_origins'] ?? ''))
            ->map(fn (string $origin) => trim($origin))
            ->filter()
            ->unique()
            ->values()
            ->all();

        $project->update([
            'name' => $data['name'],
            'slug' => Str::lower($data['slug']),
            'allowed_origins' => $origins,
            'timezone' => $data['timezone'] ?? $project->timezone,
        ]);

        return back()->with('success', 'Configuration du projet enregistrée.');
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name) ?: 'projet';
        $slug = $base;
        $suffix = 2;

        while (Project::query()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$suffix++;
        }

        return $slug;
    }
}
