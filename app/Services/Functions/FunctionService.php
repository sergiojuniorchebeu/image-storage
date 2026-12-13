<?php

namespace App\Services\Functions;

use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Models\ProjectFunction;
use App\Models\ProjectSecret;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** Deploying, calling and logging a project's functions; managing its secrets. */
class FunctionService
{
    public const NAME = '/^[a-z][a-z0-9-]{0,62}$/';

    public const SECRET = '/^[A-Z][A-Z0-9_]{0,63}$/';

    /**
     * Names a secret may not take: ours, and those that change how the
     * runtime itself behaves (NODE_OPTIONS could lift the sandbox).
     */
    private const RESERVED_SECRET = '/^(CLOUDBASE_|NODE_|DENO_|NPM_|LD_|DYLD_)|^(PATH|HOME|TMPDIR|NO_COLOR|TZ)$/';

    public function __construct(
        private readonly FunctionRunner $runner,
        private readonly FunctionAdmin $admin,
    ) {}

    /** @param array{name: string, code: string, access: string, trigger?: string|null, trigger_filter?: string|null, timeout?: int|null} $data */
    public function save(Project $project, ?ProjectFunction $function, array $data): ProjectFunction
    {
        if (! preg_match(self::NAME, $data['name'])) {
            throw ValidationException::withMessages(['name' => 'Nom invalide : minuscules, chiffres et tirets, en commençant par une lettre.']);
        }
        if (strlen($data['code']) > (int) config('baas.functions.max_code_bytes')) {
            throw ValidationException::withMessages(['code' => 'Le code dépasse 200 Ko.']);
        }
        if ($project->functions()->where('name', $data['name'])->when($function, fn ($q) => $q->whereKeyNot($function->id))->exists()) {
            throw ValidationException::withMessages(['name' => 'Une fonction porte déjà ce nom.']);
        }
        $trigger = $data['trigger'] ?? null;
        if ($trigger !== null && ! array_key_exists($trigger, FunctionTriggers::EVENTS)) {
            throw ValidationException::withMessages(['trigger' => 'Déclencheur inconnu.']);
        }
        $filter = $trigger !== null && str_starts_with($trigger, 'db.') && filled($data['trigger_filter'] ?? null) ? trim((string) $data['trigger_filter']) : null;
        if ($trigger === 'schedule') {
            $filter = FunctionScheduler::normalize((string) ($data['trigger_filter'] ?? ''))
                ?? throw ValidationException::withMessages(['trigger_filter' => 'Expression cron invalide. Exemples : « 0 8 * * * » (chaque jour à 8 h), « */15 * * * * », « @hourly ».']);
        }
        if ($function === null && $project->functions()->count() >= (int) config('baas.functions.max_per_project')) {
            throw ValidationException::withMessages(['name' => 'Limite de fonctions atteinte pour ce projet.']);
        }

        $function ??= $project->functions()->make();
        $renamed = $function->exists && $function->name !== $data['name'];
        if ($renamed) {
            $this->runner->remove($function);
        }

        $function->fill([
            'name' => $data['name'],
            'code' => $data['code'],
            'access' => $data['access'],
            'trigger' => $trigger,
            'trigger_filter' => $filter,
            'timeout' => $data['timeout'] ?? null,
        ]);
        $function->version = $function->exists ? $function->version + 1 : 1;
        $function->deployed_at = now();
        $function->save();
        $this->runner->deploy($function);

        return $function;
    }

    public function delete(ProjectFunction $function): void
    {
        $this->runner->remove($function);
        $function->delete();
    }

    public function setSecret(Project $project, string $name, string $value): void
    {
        $name = strtoupper(trim($name));
        if (! preg_match(self::SECRET, $name) || preg_match(self::RESERVED_SECRET, $name)) {
            throw ValidationException::withMessages(['name' => "« {$name} » ne peut pas être un nom de secret (MAJUSCULES, chiffres et _ ; préfixes CLOUDBASE_, NODE_, DENO_ réservés)."]);
        }
        if (! $project->secrets()->where('name', $name)->exists() && $project->secrets()->count() >= (int) config('baas.functions.max_secrets')) {
            throw ValidationException::withMessages(['name' => 'Limite de secrets atteinte.']);
        }

        $project->secrets()->updateOrCreate(['name' => $name], ['value' => $value]);
    }

    /**
     * Runs the function for an HTTP request and records the run.
     *
     * @param  string  $caller  "user:<uuid>", "key", "server", "public" or "console"
     */
    public function call(ProjectFunction $function, Request $request, string $path, ?ProjectAuthUser $user, string $caller): FunctionResult
    {
        $query = $request->getQueryString();

        $result = $this->run($function, [
            'method' => $request->getMethod(),
            'url' => "https://functions.cloudbase.local/{$function->name}".($path !== '' ? '/'.ltrim($path, '/') : '').($query ? "?{$query}" : ''),
            'headers' => $this->forwardedHeaders($request),
            'body' => substr($request->getContent(), 0, (int) config('baas.functions.max_body_bytes')),
        ], [
            'user' => $user === null ? null : [
                'uid' => $user->uuid,
                'email' => $user->email,
                'name' => $user->name,
                'roles' => $user->roleList(),
                'email_verified' => $user->email_verified_at !== null,
            ],
            'event' => null,
            'caller' => explode(':', $caller)[0],
        ], depth: 0);

        $this->record($function, $request->getMethod(), $result, $caller);

        return $result;
    }

    /**
     * Runs a background function for one event: the handler gets a POST
     * carrying the event as JSON, and the event again as ctx.event.
     *
     * @param  array<string, mixed>  $event
     */
    public function trigger(ProjectFunction $function, array $event, int $depth, string $caller = 'trigger'): FunctionResult
    {
        $result = $this->run($function, [
            'method' => 'POST',
            'url' => "https://functions.cloudbase.local/{$function->name}",
            'headers' => ['content-type' => 'application/json', 'x-cloudbase-event' => (string) $event['type']],
            'body' => (string) json_encode($event, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        ], ['user' => null, 'event' => $event, 'caller' => $caller], $depth);

        $this->record($function, 'EVENT', $result, $caller === 'trigger' ? "trigger:{$event['type']}" : $caller);

        return $result;
    }

    /**
     * An example of the event a function listens to, for console tests.
     *
     * @return array<string, mixed>
     */
    public function sampleEvent(ProjectFunction $function): array
    {
        $type = (string) $function->trigger;
        if ($type === 'schedule') {
            return FunctionScheduler::event($function, now()->startOfMinute());
        }

        $payload = match (true) {
            str_starts_with($type, 'db.') => [
                'collection' => $function->trigger_filter ?? 'articles',
                'id' => '00000000-0000-0000-0000-000000000000',
                'owner' => null,
                'data' => $type === 'db.deleted' ? null : ['title' => 'Exemple'],
                'before' => $type === 'db.created' ? null : ['title' => 'Avant'],
                'actor' => 'console',
            ],
            str_starts_with($type, 'auth.') => ['user' => ['uid' => '00000000-0000-0000-0000-000000000000', 'email' => 'exemple@example.com', 'name' => 'Exemple', 'roles' => [], 'email_verified' => false]],
            default => ['file' => ['id' => 0, 'name' => 'exemple.png', 'size' => 1024, 'type' => 'image/png', 'url' => null, 'owner' => null]],
        };

        return ['type' => $type, ...$payload, 'timestamp' => now()->toIso8601String()];
    }

    /**
     * @param  array{method: string, url: string, headers: array<string, string>, body: string}  $request
     * @param  array<string, mixed>  $context
     */
    private function run(ProjectFunction $function, array $request, array $context, int $depth): FunctionResult
    {
        $project = $function->project;

        return $this->runner->invoke(
            $function,
            $request,
            [...$context, 'project' => ['name' => $project->name, 'uuid' => $project->uuid, 'timezone' => $project->timezone]],
            $this->environment($project, $function),
            fn (string $operation, array $args) => $this->admin->handle($project, $operation, $args, $depth),
        );
    }

    /** @return array<string, string> */
    private function environment(Project $project, ProjectFunction $function): array
    {
        return [
            ...$project->secrets()->get()->mapWithKeys(fn (ProjectSecret $secret) => [$secret->name => $secret->value])->all(),
            'CLOUDBASE_URL' => rtrim((string) config('app.url'), '/'),
            'CLOUDBASE_PROJECT_KEY' => (string) $project->plainApiKey('public'),
            'CLOUDBASE_FUNCTION' => $function->name,
        ];
    }

    /** @return array<string, string> */
    private function forwardedHeaders(Request $request): array
    {
        $headers = [];
        foreach ($request->headers->all() as $name => $values) {
            // The caller's cookies and the project key stay out of user code;
            // Authorization is kept so a function can act as the signed-in user.
            if (in_array($name, ['cookie', 'x-project-key', 'host', 'content-length'], true)) {
                continue;
            }
            // Never hand a server key to user code.
            if ($name === 'authorization' && str_contains(implode(',', $values), 'sk_live_')) {
                continue;
            }
            $headers[$name] = implode(', ', $values);
        }

        return $headers;
    }

    private function record(ProjectFunction $function, string $method, FunctionResult $result, string $caller): void
    {
        $function->runs()->create([
            'version' => $function->version,
            'method' => $method,
            'status' => $result->status,
            'duration_ms' => $result->durationMs,
            'caller' => $caller,
            'error' => $result->error !== null ? mb_substr($result->error, 0, 1000) : null,
            'logs' => $result->logs !== '' ? mb_substr($result->logs, 0, 10000) : null,
            'created_at' => now(),
        ]);

        // Keep the last 100 runs per function.
        $keepFrom = $function->runs()->orderByDesc('id')->skip(100)->value('id');
        if ($keepFrom !== null) {
            $function->runs()->where('id', '<=', $keepFrom)->delete();
        }
    }
}
