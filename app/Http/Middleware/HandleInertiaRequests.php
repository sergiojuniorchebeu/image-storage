<?php

namespace App\Http\Middleware;

use App\Services\ProjectContext;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        return [
            ...parent::share($request),
            'name' => config('app.name'),
            'auth' => [
                'user' => $request->user(),
            ],
            'project' => fn () => $this->ownsProject($request)
                ? app(ProjectContext::class)->current($request)?->only(['uuid', 'name', 'slug', 'plan'])
                : null,
            'projects' => fn () => $this->ownsProject($request)
                ? $request->user()->projects()->oldest()->get(['uuid', 'name', 'slug', 'plan'])
                : [],
            'enabledServices' => fn () => $this->ownsProject($request) && ($project = app(ProjectContext::class)->current($request)) !== null
                ? $project->services()->whereNotNull('enabled_at')->pluck('service')
                : [],
            'flash' => [
                'success' => fn () => $request->session()->get('success'),
                'error' => fn () => $request->session()->get('error'),
                'api_token' => fn () => $request->session()->get('api_token'),
                'public_api_key' => fn () => $request->session()->get('public_api_key'),
                'database_query' => fn () => $request->session()->get('database_query'),
                'revealed_secret' => fn () => $request->session()->get('revealed_secret'),
                'function_test' => fn () => $request->session()->get('function_test'),
                'new_server_key' => fn () => $request->session()->get('new_server_key'),
            ],
        ];
    }

    private function ownsProject(Request $request): bool
    {
        return $request->user() !== null && ! $request->user()->isAdmin();
    }
}
