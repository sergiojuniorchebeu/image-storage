<?php

namespace App\Http\Controllers;

use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Models\ProjectFunction;
use App\Models\ProjectFunctionRun;
use App\Services\Functions\FunctionResult;
use App\Services\Functions\FunctionRunner;
use App\Services\Functions\FunctionScheduler;
use App\Services\Functions\FunctionService;
use App\Services\Functions\FunctionTriggers;
use App\Services\ProjectContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use RuntimeException;

/** Console: write, deploy, test and watch functions; manage secrets. */
class DashboardFunctionController extends Controller
{
    public const TEMPLATE = <<<'TS'
// Appelée par POST /api/v1/functions/{nom}
// ctx.user : l’utilisateur connecté (ou null), avec ses rôles.
// Les secrets du projet sont des variables d’environnement : Deno.env.get('NOM').

export default async (req: Request, ctx: Context) => {
    const { name } = await req.json().catch(() => ({ name: 'inconnu' }));
    console.log('Appel par', ctx.user?.email ?? 'un visiteur');

    return Response.json({
        message: `Bonjour ${name}`,
        user: ctx.user?.email ?? null,
    });
};

type Context = {
    user: { uid: string; email: string; name: string | null; roles: string[] } | null;
    project: { name: string; uuid: string };
    admin: any; // accès complet aux données du projet (ctx.admin.collection('…').add(…))
};
TS;

    /** Starting code for a scheduled function. */
    public const SCHEDULE_TEMPLATE = <<<'TS'
// Lancée automatiquement selon l’expression cron, à l’heure du projet
// (fuseau réglé dans Paramètres du projet).
// Exemple : chaque nuit, supprime les brouillons de plus de 30 jours.

export default async (_req: Request, ctx: Context) => {
    const limite = Date.now() - 30 * 24 * 3600 * 1000;
    const { data } = await ctx.admin.collection('brouillons').list({ perPage: 100 });

    let supprimés = 0;
    for (const doc of data) {
        if (new Date(doc.created_at).getTime() < limite) {
            await ctx.admin.collection('brouillons').delete(doc.id);
            supprimés++;
        }
    }
    console.log(`${supprimés} brouillon(s) supprimé(s) — planifié à ${ctx.event.scheduled_at}`);
};

type Context = {
    event: { type: 'schedule'; schedule: string; timezone: string; scheduled_at: string };
    admin: any;
};
TS;

    /** Starting code for a function bound to an event. */
    public const TRIGGER_TEMPLATE = <<<'TS'
// Lancée automatiquement à chaque événement choisi (ex. un document créé).
// ctx.event : ce qui s’est passé ; ctx.admin : accès complet au projet,
// les règles de sécurité ne s’appliquent pas.

export default async (_req: Request, ctx: Context) => {
    const event = ctx.event;
    console.log(event.type, event.collection ?? '', event.id ?? '');

    if (event.type === 'db.created') {
        await ctx.admin.collection('journal').add({
            action: `Nouveau document dans ${event.collection}`,
            document: event.id,
        });
    }
};

type Context = {
    event: {
        type: string;
        collection?: string; id?: string; owner?: string | null;
        data?: Record<string, unknown> | null; before?: Record<string, unknown> | null;
        user?: { uid: string; email: string; name: string | null; roles: string[] };
        file?: { id: number; name: string; size: number; type: string; url: string | null; owner: string | null };
    };
    admin: any;
};
TS;

    public function index(Request $request, ProjectContext $context, FunctionRunner $runner): Response
    {
        $project = $context->current($request);
        $functions = $project->functions()->orderBy('name')->get();

        return Inertia::render('dashboard/functions', [
            'enabled' => $project->isServiceEnabled('functions'),
            'runtime' => $runner->runtime(),
            // Runtime details concern whoever hosts Cloudbase, not the
            // developers using it: shown locally and to platform admins.
            'operator' => app()->isLocal() || $request->user()?->role === 'admin',
            'functions' => $functions->map(fn (ProjectFunction $function) => [
                ...$function->only(['id', 'name', 'code', 'access', 'trigger', 'trigger_filter', 'timeout', 'version', 'deployed_at']),
                'next_run_at' => $function->trigger === 'schedule' ? FunctionScheduler::nextRun((string) $function->trigger_filter, $project->timezone)?->toIso8601String() : null,
                'runs' => $function->runs()->latest('id')->limit(30)->get(['id', 'version', 'method', 'status', 'duration_ms', 'caller', 'error', 'logs', 'created_at'])
                    ->map(fn (ProjectFunctionRun $run) => $run->toArray()),
            ]),
            'secrets' => $project->secrets()->orderBy('name')->get(['name', 'updated_at']),
            'hookBase' => url("/api/v1/hooks/{$project->uuid}"),
            'apiBase' => url('/api/v1/functions'),
            'template' => self::TEMPLATE,
            'triggerTemplate' => self::TRIGGER_TEMPLATE,
            'scheduleTemplate' => self::SCHEDULE_TEMPLATE,
            'events' => FunctionTriggers::EVENTS,
            'timezone' => $project->timezone,
        ]);
    }

    public function store(Request $request, ProjectContext $context, FunctionService $functions): RedirectResponse
    {
        $project = $context->current($request);
        $data = $request->validate([
            'id' => ['nullable', 'integer'],
            'name' => ['required', 'string', 'max:63'],
            'code' => ['required', 'string'],
            'access' => ['required', Rule::in(ProjectFunction::ACCESS)],
            'trigger' => ['nullable', Rule::in(array_keys(FunctionTriggers::EVENTS))],
            'trigger_filter' => ['nullable', 'string', 'max:64'],
            'timeout' => ['nullable', 'integer', 'min:1', 'max:60'],
        ]);

        $function = isset($data['id']) ? $this->find($project, $data['id']) : null;
        $saved = $functions->save($project, $function, $data);

        return back()->with('success', "« {$saved->name} » déployée (version {$saved->version}).");
    }

    /** Runs the function from the console, as a visitor or as one of the project's users. */
    public function test(Request $request, int $function, ProjectContext $context, FunctionService $functions): RedirectResponse
    {
        $project = $context->current($request);
        $model = $this->find($project, $function);
        $data = $request->validate([
            'method' => ['required', Rule::in(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])],
            'path' => ['nullable', 'string', 'max:500'],
            'body' => ['nullable', 'string', 'max:100000'],
            'as_user' => ['nullable', 'string'],
        ]);

        $user = filled($data['as_user'] ?? null)
            ? $project->authUsers()->where(fn ($query) => $query->where('email', mb_strtolower(trim($data['as_user'])))->orWhere('uuid', $data['as_user']))->first()
            : null;
        if (filled($data['as_user'] ?? null) && $user === null) {
            return back()->withErrors(['as_user' => 'Aucun utilisateur avec cet e-mail dans le projet.']);
        }

        try {
            $result = $model->isTriggered()
                ? $functions->trigger($model, $this->testEvent($model, $data['body'] ?? null, $functions), 1, 'console')
                : $this->callOverHttp($model, $data, $user, $functions);
        } catch (RuntimeException $exception) {
            return back()->with('error', $exception->getMessage());
        }

        return back()->with('function_test', [
            'function' => $model->id,
            'status' => $result->status,
            'headers' => $result->headers,
            'body' => mb_substr($result->body, 0, 20000),
            'logs' => $result->logs,
            'error' => $result->error,
            'duration_ms' => $result->durationMs,
        ]);
    }

    /** @param array<string, mixed> $data */
    private function callOverHttp(ProjectFunction $model, array $data, ?ProjectAuthUser $user, FunctionService $functions): FunctionResult
    {
        $call = Request::create('/'.ltrim($data['path'] ?? '', '/'), $data['method'], server: ['CONTENT_TYPE' => 'application/json'], content: $data['body'] ?? '');

        return $functions->call($model, $call, ltrim($data['path'] ?? '', '/'), $user, 'console');
    }

    /**
     * The event sent by a console test: the one typed in the body, else an example.
     *
     * @return array<string, mixed>
     */
    private function testEvent(ProjectFunction $model, ?string $body, FunctionService $functions): array
    {
        $typed = json_decode((string) $body, true);

        return is_array($typed) && ! array_is_list($typed) && $typed !== []
            ? [...$typed, 'type' => $model->trigger]
            : $functions->sampleEvent($model);
    }

    public function destroy(Request $request, int $function, ProjectContext $context, FunctionService $functions): RedirectResponse
    {
        $model = $this->find($context->current($request), $function);
        $functions->delete($model);

        return back()->with('success', "« {$model->name} » supprimée.");
    }

    public function storeSecret(Request $request, ProjectContext $context, FunctionService $functions): RedirectResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:64'], 'value' => ['required', 'string', 'max:10000']]);
        $functions->setSecret($context->current($request), $data['name'], $data['value']);

        return back()->with('success', 'Secret '.strtoupper(trim($data['name'])).' enregistré.');
    }

    public function destroySecret(Request $request, string $name, ProjectContext $context): RedirectResponse
    {
        $context->current($request)->secrets()->where('name', $name)->delete();

        return back()->with('success', "Secret {$name} supprimé.");
    }

    private function find(Project $project, int $id): ProjectFunction
    {
        return $project->functions()->findOrFail($id);
    }
}
