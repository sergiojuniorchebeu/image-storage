<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectFunction;
use App\Models\ProjectFunctionRun;
use App\Services\Functions\FunctionScheduler;
use App\Services\Functions\FunctionService;
use App\Services\Functions\FunctionTriggers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Functions and secrets managed from a terminal (the cloudbase CLI) or a CI,
 * with a server key holding "functions.manage": code lives in Git, deploys
 * are one command.
 */
class FunctionManageController extends Controller
{
    public function __construct(private readonly FunctionService $functions) {}

    public function index(Request $request): JsonResponse
    {
        $project = $this->project($request);

        return response()->json(['data' => $project->functions()->orderBy('name')->get()->map($this->present(...))]);
    }

    /** Creates or redeploys the function named in the URL. */
    public function deploy(Request $request, string $name): JsonResponse
    {
        $project = $this->project($request);
        $data = $request->validate([
            'code' => ['required', 'string'],
            'access' => ['nullable', Rule::in(ProjectFunction::ACCESS)],
            'trigger' => ['nullable', Rule::in(array_keys(FunctionTriggers::EVENTS))],
            'trigger_filter' => ['nullable', 'string', 'max:64'],
            'timeout' => ['nullable', 'integer', 'min:1', 'max:60'],
        ]);

        $existing = $project->functions()->where('name', $name)->first();
        if ($existing !== null && $existing->code === $data['code'] && $existing->access === ($data['access'] ?? 'key')
            && $existing->trigger === ($data['trigger'] ?? null) && $existing->timeout === ($data['timeout'] ?? null)
            && $existing->trigger_filter === $this->filter($data)) {
            return response()->json(['data' => $this->present($existing), 'changed' => false]);
        }

        $saved = $this->functions->save($project, $existing, [...$data, 'name' => $name, 'access' => $data['access'] ?? 'key']);

        return response()->json(['data' => $this->present($saved), 'changed' => true], $existing === null ? 201 : 200);
    }

    public function destroy(Request $request, string $name): JsonResponse
    {
        $this->functions->delete($this->find($request, $name));

        return response()->json(status: 204);
    }

    public function logs(Request $request, string $name): JsonResponse
    {
        $runs = $this->find($request, $name)->runs()->latest('id')->limit(min(100, max(1, $request->integer('limit', 20))))->get();

        return response()->json(['data' => $runs->map(fn (ProjectFunctionRun $run) => $run->only(['id', 'version', 'method', 'status', 'duration_ms', 'caller', 'error', 'logs', 'created_at']))]);
    }

    public function secrets(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->project($request)->secrets()->orderBy('name')->get(['name', 'updated_at'])]);
    }

    public function setSecret(Request $request, string $name): JsonResponse
    {
        $data = $request->validate(['value' => ['required', 'string', 'max:10000']]);
        $this->functions->setSecret($this->project($request), $name, $data['value']);

        return response()->json(['data' => ['name' => strtoupper(trim($name))]]);
    }

    public function unsetSecret(Request $request, string $name): JsonResponse
    {
        $deleted = $this->project($request)->secrets()->where('name', strtoupper($name))->delete();

        return $deleted > 0 ? response()->json(status: 204) : response()->json(['message' => 'Secret introuvable.', 'code' => 'not_found'], 404);
    }

    /** @param array<string, mixed> $data */
    private function filter(array $data): ?string
    {
        $trigger = $data['trigger'] ?? null;

        return match (true) {
            $trigger === 'schedule' => FunctionScheduler::normalize((string) ($data['trigger_filter'] ?? '')),
            $trigger !== null && str_starts_with($trigger, 'db.') && filled($data['trigger_filter'] ?? null) => trim((string) $data['trigger_filter']),
            default => null,
        };
    }

    /** @return array<string, mixed> */
    private function present(ProjectFunction $function): array
    {
        $project = $function->project;

        return [
            ...$function->only(['name', 'access', 'trigger', 'trigger_filter', 'timeout', 'version', 'deployed_at']),
            'url' => $function->isTriggered() ? null : url($function->access === 'public' ? "/api/v1/hooks/{$project->uuid}/{$function->name}" : "/api/v1/functions/{$function->name}"),
            'next_run_at' => $function->trigger === 'schedule' ? FunctionScheduler::nextRun((string) $function->trigger_filter, $project->timezone)?->toIso8601String() : null,
        ];
    }

    private function find(Request $request, string $name): ProjectFunction
    {
        return $this->project($request)->functions()->where('name', $name)->first()
            ?? abort(response()->json(['message' => "Fonction « {$name} » introuvable.", 'code' => 'not_found'], 404));
    }

    private function project(Request $request): Project
    {
        $project = $request->attributes->get('project');
        abort_unless($project->isServiceEnabled('functions'), response()->json(['message' => 'Le service Fonctions doit être activé dans la console du projet.', 'code' => 'service_disabled'], 403));

        return $project;
    }
}
