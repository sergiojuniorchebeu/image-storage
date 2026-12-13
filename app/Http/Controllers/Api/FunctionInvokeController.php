<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\AuthFlowException;
use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectApiKey;
use App\Models\ProjectApiKeyLog;
use App\Models\ProjectAuthUser;
use App\Models\ProjectFunction;
use App\Services\AuthSessionService;
use App\Services\Functions\FunctionResult;
use App\Services\Functions\FunctionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Calls a function over HTTP:
 *  - /api/v1/functions/{name}: with the project key (plus the user's session
 *    when signed in) or a server key;
 *  - /api/v1/hooks/{project}/{name}: no key, for "public" functions only
 *    (webhooks from Stripe, GitHub…).
 */
class FunctionInvokeController extends Controller
{
    public function __construct(
        private readonly FunctionService $functions,
        private readonly AuthSessionService $sessions,
    ) {}

    public function invoke(Request $request, string $name, string $path = ''): Response
    {
        $plain = $request->header('X-Project-Key') ?? $request->bearerToken();
        $key = is_string($plain) && preg_match('/^(pk|sk)_live_/', $plain)
            ? ProjectApiKey::query()->with('project.user')->where('key_hash', hash('sha256', $plain))->first()
            : null;
        if ($key === null || ! $key->isUsable()) {
            return $this->error('Une clé projet valide est requise (X-Project-Key).', 'invalid_key', 401);
        }

        $project = $key->project;
        $origin = $request->headers->get('Origin');
        if ($origin !== null && ! $project->allowsOrigin($origin)) {
            return $this->error("L’origine {$origin} n’est pas autorisée pour ce projet.", 'origin_not_allowed', 403);
        }
        $key->forceFill(['last_used_at' => now()])->save();

        if ($key->type === 'secret') {
            $response = $key->allows('functions.invoke')
                ? $this->invokeWith($request, $project, $name, $path, $key, $origin)
                : $this->error('Cette clé serveur n’a pas le droit « functions.invoke ».', 'scope_denied', 403);
            ProjectApiKeyLog::record($key, $request, $response->getStatusCode());

            return $response;
        }

        return $this->invokeWith($request, $project, $name, $path, $key, $origin);
    }

    private function invokeWith(Request $request, Project $project, string $name, string $path, ProjectApiKey $key, ?string $origin): Response
    {

        $function = $this->function($project, $name);
        if ($function instanceof Response) {
            return $function;
        }

        $user = null;
        $caller = $key->type === 'secret' ? 'server' : 'key';
        if ($key->type === 'public' && $request->header('X-Project-Key') !== null && $request->bearerToken() !== null) {
            try {
                [$user] = $this->sessions->fromRequest($request, $project);
                $caller = "user:{$user->uuid}";
            } catch (AuthFlowException $exception) {
                return $exception->render();
            }
        }
        if ($function->access === 'user' && $user === null && $caller !== 'server') {
            return $this->error('Cette fonction demande un utilisateur connecté.', 'invalid_session', 401);
        }

        return $this->run($function, $request, $path, $user, $caller, $origin);
    }

    /** Webhook URL: only functions marked "public" answer here. */
    public function hook(Request $request, string $project, string $name, string $path = ''): Response
    {
        $model = Project::query()->with('user')->where('uuid', $project)->first();
        $function = $model === null ? null : $this->function($model, $name);

        if ($function === null || $function instanceof Response || $function->access !== 'public') {
            return $this->error('Fonction introuvable.', 'not_found', 404);
        }

        return $this->run($function, $request, $path, null, 'public', null);
    }

    private function function(Project $project, string $name): ProjectFunction|Response
    {
        if (! $project->isServiceEnabled('functions')) {
            return $this->error('Le service Fonctions doit être activé dans la console du projet.', 'service_disabled', 403);
        }
        if ($project->user?->is_suspended) {
            return $this->error('Ce projet est suspendu.', 'project_suspended', 403);
        }

        $function = $project->functions()->where('name', $name)->first();
        if ($function?->isTriggered()) {
            return $this->error("« {$name} » se déclenche sur l’événement {$function->trigger}, pas par un appel HTTP.", 'event_function', 405);
        }

        return $function ?? $this->error('Fonction introuvable.', 'not_found', 404);
    }

    private function run(ProjectFunction $function, Request $request, string $path, ?ProjectAuthUser $user, string $caller, ?string $origin): Response
    {
        $limiter = "functions:{$function->project_id}:".($user?->uuid ?? $request->ip());
        if (RateLimiter::tooManyAttempts($limiter, (int) config('baas.functions.rate_limit'))) {
            return $this->error('Trop d’appels. Réessayez dans une minute.', 'too_many_requests', 429);
        }
        RateLimiter::hit($limiter, 60);

        if (strlen($request->getContent()) > (int) config('baas.functions.max_body_bytes')) {
            return $this->error('Corps de requête trop volumineux (1 Mo max).', 'payload_too_large', 413);
        }

        try {
            $result = $this->functions->call($function, $request, $path, $user, $caller);
        } catch (RuntimeException $exception) {
            return $this->error($exception->getMessage(), 'runtime_unavailable', 503);
        }

        return $this->respond($result, $origin);
    }

    private function respond(FunctionResult $result, ?string $origin): Response
    {
        $response = response($result->body, $result->status, $result->headers);
        $response->headers->set('X-Cloudbase-Duration', (string) $result->durationMs);
        if ($origin !== null) {
            $response->headers->set('Access-Control-Allow-Origin', $origin);
            $response->headers->set('Vary', 'Origin', false);
        }

        return $response;
    }

    private function error(string $message, string $code, int $status): JsonResponse
    {
        return response()->json(['message' => $message, 'code' => $code], $status);
    }
}
