<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Services\AuthRoleService;
use App\Services\AuthSessionService;
use App\Services\ProjectSeeder;
use App\Services\SeedException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Server-only operations (secret key): roles and seeds, for scripts and CI. */
class AdminController extends Controller
{
    public function roles(Request $request, string $user, AuthRoleService $roles, AuthSessionService $sessions): JsonResponse
    {
        $data = $request->validate(['roles' => ['present', 'array'], 'roles.*' => ['string']]);
        $model = $this->project($request)->authUsers()->where('uuid', $user)->firstOrFail();

        return response()->json(['data' => ['user' => $sessions->present($roles->assign($model, $data['roles']))]]);
    }

    /** Saves the seed under `name` (default "api") and runs it, optionally after a reset. */
    public function seed(Request $request, ProjectSeeder $seeder): JsonResponse
    {
        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:80'],
            'seed' => ['required', 'array'],
            'reset' => ['boolean'],
        ]);

        $seed = $this->project($request)->seeds()->firstOrNew(['name' => $data['name'] ?? 'api']);
        $seed->content = json_encode($data['seed'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $seed->save();

        try {
            $reset = $request->boolean('reset') ? $seeder->reset($seed) : null;
            $result = $seeder->run($seed);
        } catch (SeedException $exception) {
            return response()->json(['message' => 'Seed invalide.', 'code' => 'invalid_seed', 'errors' => $exception->errors], 422);
        }

        return response()->json(['data' => ['seed' => $seed->name, 'reset' => $reset, ...$result]]);
    }

    private function project(Request $request): Project
    {
        return $request->attributes->get('project');
    }
}
