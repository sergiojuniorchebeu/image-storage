<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Models\User;
use App\Services\Functions\FunctionRunner;
use App\Services\Functions\FunctionScheduler;
use App\Services\Functions\FunctionTriggers;
use App\Services\ProjectDatabaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Background functions (events) and ctx.admin, run for real in Node or Deno. */
class FunctionTriggersTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $publicKey;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'baas.functions.path' => storage_path('framework/testing/functions-'.uniqid()),
            'baas.database_path' => storage_path('framework/testing/databases-'.uniqid()),
        ]);

        if (app(FunctionRunner::class)->runtime() === null) {
            $this->markTestSkipped('Ni Deno ni Node 22.6+ ne sont installés.');
        }

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'Boutique']);
        $this->project = $owner->projects()->firstOrFail();
        foreach (['functions', 'database', 'auth'] as $service) {
            $this->patch("/dashboard/services/{$service}", ['enabled' => true]);
        }
        $this->publicKey = $this->project->plainApiKey('public');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory((string) config('baas.functions.path'));
        File::deleteDirectory((string) config('baas.database_path'));
        parent::tearDown();
    }

    private function deploy(string $name, string $code, ?string $trigger = null, ?string $filter = null): void
    {
        $this->post('/dashboard/functions', ['name' => $name, 'code' => $code, 'access' => 'key', 'trigger' => $trigger, 'trigger_filter' => $filter])->assertSessionHasNoErrors();
    }

    private function app(string $method, string $uri, array $body = [], ?ProjectAuthUser $user = null): TestResponse
    {
        $this->flushHeaders();
        $user ??= $this->project->authUsers()->firstOrCreate(['email' => 'ada@example.com']);
        $token = $user->createToken('auth-session:test', ['*'], now()->addDay())->plainTextToken;

        return $this->withHeaders(['X-Project-Key' => $this->publicKey, 'Authorization' => "Bearer {$token}"])->json($method, $uri, $body);
    }

    /** @return list<array<string, mixed>> */
    private function documents(string $collection): array
    {
        $store = app(ProjectDatabaseService::class)->documentStore($this->project);

        return $store->exists($collection) ? $store->page($collection, null, 1, 100)['data'] : [];
    }

    public function test_ctx_admin_reads_and_writes_everything_without_rules(): void
    {
        $ada = $this->project->authUsers()->create(['email' => 'ada@example.com']);
        $this->put('/dashboard/auth/roles', ['roles' => ['admin', 'editor'], 'default_roles' => []])->assertSessionHasNoErrors();

        $this->deploy('promouvoir', <<<'TS'
            export default async (req: Request, ctx: any) => {
                const { uid } = await req.json();
                const note = await ctx.admin.collection('notes').add({ texte: 'privée' }, { owner: uid });
                const updated = await ctx.admin.collection('notes').update(note.id, { lu: true });
                const user = await ctx.admin.users.setRoles(uid, ['editor']);
                const [list, missing] = await Promise.all([
                    ctx.admin.collection('notes').list({ owner: uid }),
                    ctx.admin.collection('notes').get('inconnu'),
                ]);
                let error = null;
                try { await ctx.admin.users.setRoles(uid, ['pirate']); } catch (e) { error = (e as Error).message; }
                return { note: updated, roles: user.roles, total: list.meta.total, missing, error };
            };
            TS);

        $this->flushHeaders();
        $response = $this->withHeaders(['X-Project-Key' => $this->publicKey])->postJson('/api/v1/functions/promouvoir', ['uid' => $ada->uuid])->assertOk();

        $response->assertJson(['note' => ['owner' => $ada->uuid, 'data' => ['texte' => 'privée', 'lu' => true]], 'roles' => ['editor'], 'total' => 1, 'missing' => null]);
        $this->assertStringContainsString('pirate', (string) $response->json('error'));
        $this->assertSame(['editor'], $ada->refresh()->roleList());
    }

    public function test_a_document_created_by_an_app_runs_the_function_bound_to_it(): void
    {
        $this->deploy('journaliser', <<<'TS'
            export default async (req: Request, ctx: any) => {
                const body = await req.json();
                await ctx.admin.collection('journal').add({ type: ctx.event.type, doc: ctx.event.id, titre: ctx.event.data?.titre ?? null, avant: ctx.event.before?.titre ?? null, meme: body.id === ctx.event.id });
            };
            TS, 'db.created', 'articles');
        $this->deploy('suivre', <<<'TS'
            export default async (_req: Request, ctx: any) => {
                await ctx.admin.collection('journal').add({ type: ctx.event.type, doc: ctx.event.id, titre: ctx.event.data?.titre ?? null, avant: ctx.event.before?.titre ?? null });
            };
            TS, 'db.updated');

        $id = $this->app('POST', '/api/v1/db/articles/documents', ['data' => ['titre' => 'Bonjour']])->assertCreated()->json('data.id');
        $this->app('POST', '/api/v1/db/brouillons/documents', ['data' => ['titre' => 'Ignoré']])->assertCreated();
        $this->app('PATCH', "/api/v1/db/articles/documents/{$id}", ['data' => ['titre' => 'Bonsoir']])->assertOk();

        $journal = collect($this->documents('journal'))->pluck('data')->sortBy('type')->values()->all();
        $this->assertSame([
            ['type' => 'db.created', 'doc' => $id, 'titre' => 'Bonjour', 'avant' => null, 'meme' => true],
            ['type' => 'db.updated', 'doc' => $id, 'titre' => 'Bonsoir', 'avant' => 'Bonjour'],
        ], array_map(fn ($entry) => array_intersect_key($entry, array_flip(['type', 'doc', 'titre', 'avant', 'meme'])), $journal));

        $run = $this->project->functions()->where('name', 'journaliser')->firstOrFail()->runs()->firstOrFail();
        $this->assertSame(['EVENT', 200, 'trigger:db.created'], [$run->method, $run->status, $run->caller]);
    }

    public function test_a_function_writing_where_it_listens_stops_after_a_few_levels(): void
    {
        $this->deploy('echo', <<<'TS'
            export default async (_req: Request, ctx: any) => {
                await ctx.admin.collection('boucle').add({ depuis: ctx.event.id });
            };
            TS, 'db.created', 'boucle');

        $this->app('POST', '/api/v1/db/boucle/documents', ['data' => ['n' => 0]])->assertCreated();

        $this->assertCount(1 + FunctionTriggers::MAX_DEPTH, $this->documents('boucle'));
    }

    public function test_sign_ups_run_auth_triggers_but_seeds_do_not(): void
    {
        $this->deploy('bienvenue', <<<'TS'
            export default async (_req: Request, ctx: any) => {
                await ctx.admin.collection('profils').add({ email: ctx.event.user.email }, { owner: ctx.event.user.uid });
            };
            TS, 'auth.user.created');

        $this->flushHeaders();
        $uid = $this->withHeaders(['X-Project-Key' => $this->publicKey])
            ->postJson('/api/v1/auth/signup', ['email' => 'grace@example.com', 'password' => 'secret-pass'])
            ->assertSuccessful() ? $this->project->authUsers()->where('email', 'grace@example.com')->value('uuid') : null;

        $this->post('/dashboard/seeds', ['name' => 'demo', 'content' => json_encode(['users' => [['email' => 'seed@example.com', 'password' => 'motdepasse']]])]);
        $this->post('/dashboard/seeds/'.$this->project->seeds()->firstOrFail()->id.'/run')->assertSessionHasNoErrors();

        $profiles = $this->documents('profils');
        $this->assertCount(1, $profiles);
        $this->assertSame(['grace@example.com', $uid], [$profiles[0]['data']['email'], $profiles[0]['owner']]);
    }

    public function test_event_functions_are_not_reachable_over_http_and_can_be_tested_from_the_console(): void
    {
        $this->deploy('surveiller', <<<'TS'
            export default async (_req: Request, ctx: any) => {
                console.log('événement', ctx.event.type, ctx.event.collection);
                return { recu: ctx.event.type };
            };
            TS, 'db.deleted', 'commandes');
        $function = $this->project->functions()->firstOrFail();

        $this->flushHeaders();
        $this->withHeaders(['X-Project-Key' => $this->publicKey])->postJson('/api/v1/functions/surveiller')
            ->assertStatus(405)->assertJson(['code' => 'event_function']);

        $this->post("/dashboard/functions/{$function->id}/test", ['method' => 'POST'])
            ->assertSessionHas('function_test', fn ($test) => $test['status'] === 200 && json_decode($test['body'], true) === ['recu' => 'db.deleted'] && str_contains($test['logs'], 'événement db.deleted commandes'));

        $this->post('/dashboard/functions', ['name' => 'x', 'code' => 'export default () => 1', 'access' => 'key', 'trigger' => 'db.inconnu'])->assertSessionHasErrors('trigger');
    }

    public function test_scheduled_functions_run_when_their_cron_expression_is_due(): void
    {
        $this->deploy('nettoyage', <<<'TS'
            export default async (_req: Request, ctx: any) => {
                await ctx.admin.collection('passages').add({ type: ctx.event.type, cron: ctx.event.schedule, a: ctx.event.scheduled_at });
            };
            TS, 'schedule', ' 0  8 * * * ');
        $function = $this->project->functions()->firstOrFail();
        $this->assertSame('0 8 * * *', $function->trigger_filter);
        $this->project->forceFill(['timezone' => 'UTC'])->save();

        $scheduler = app(FunctionScheduler::class);
        $this->assertSame(0, $scheduler->dispatchDue(Carbon::parse('2026-10-21 07:59:00', 'UTC')));
        $this->assertSame(1, $scheduler->dispatchDue(Carbon::parse('2026-10-21 08:00:30', 'UTC')));
        // A second scheduler in the same minute does not run it twice.
        $this->assertSame(0, $scheduler->dispatchDue(Carbon::parse('2026-10-21 08:00:50', 'UTC')));

        $this->assertSame([['type' => 'schedule', 'cron' => '0 8 * * *', 'a' => '2026-10-21T08:00:00+00:00']], collect($this->documents('passages'))->pluck('data')->all());
        $this->assertSame('trigger:schedule', $function->runs()->firstOrFail()->caller);

        $this->get('/dashboard/functions')->assertInertia(fn ($page) => $page->where('functions.0.next_run_at', fn ($next) => Carbon::parse($next)->format('H:i') === '08:00'));

        $this->patch('/dashboard/services/functions', ['enabled' => false]);
        $this->assertSame(0, $scheduler->dispatchDue(Carbon::parse('2026-10-22 08:00:00', 'UTC')));
    }

    public function test_invalid_cron_expressions_are_refused(): void
    {
        $this->post('/dashboard/functions', ['name' => 'x', 'code' => 'export default () => 1', 'access' => 'key', 'trigger' => 'schedule', 'trigger_filter' => 'tous les jours'])->assertSessionHasErrors('trigger_filter');
        $this->post('/dashboard/functions', ['name' => 'x', 'code' => 'export default () => 1', 'access' => 'key', 'trigger' => 'schedule'])->assertSessionHasErrors('trigger_filter');
        $this->post('/dashboard/functions', ['name' => 'x', 'code' => 'export default () => 1', 'access' => 'key', 'trigger' => 'schedule', 'trigger_filter' => '@hourly'])->assertSessionHasNoErrors();
    }

    public function test_cron_follows_the_project_time_zone_and_daylight_saving(): void
    {
        $this->assertSame('Europe/Paris', $this->project->timezone, 'Les nouveaux projets partent du fuseau par défaut.');
        $this->deploy('matin', 'export default async (_req: Request, ctx: any) => { await ctx.admin.collection("passages").add({ a: ctx.event.scheduled_at, tz: ctx.event.timezone, projet: ctx.project.timezone }); };', 'schedule', '0 8 * * *');
        $scheduler = app(FunctionScheduler::class);

        // 8 h à Paris : 6 h UTC en heure d’été, 7 h UTC en heure d’hiver.
        $this->assertSame(0, $scheduler->dispatchDue(Carbon::parse('2026-10-21 08:00:00', 'UTC')));
        $this->assertSame(1, $scheduler->dispatchDue(Carbon::parse('2026-10-21 06:00:00', 'UTC')));
        $this->assertSame(1, $scheduler->dispatchDue(Carbon::parse('2026-12-01 07:00:00', 'UTC')));

        $this->assertSame([
            ['a' => '2026-10-21T08:00:00+02:00', 'tz' => 'Europe/Paris', 'projet' => 'Europe/Paris'],
            ['a' => '2026-12-01T08:00:00+01:00', 'tz' => 'Europe/Paris', 'projet' => 'Europe/Paris'],
        ], collect($this->documents('passages'))->pluck('data')->sortBy('a')->values()->all());

        $this->get('/dashboard/functions')->assertInertia(fn ($page) => $page
            ->where('timezone', 'Europe/Paris')
            ->where('functions.0.next_run_at', fn ($next) => str_ends_with(substr($next, 0, 19), 'T08:00:00')));

        // Changed in the project settings.
        $settings = ['name' => $this->project->name, 'slug' => $this->project->slug, 'allowed_origins' => ''];
        $this->patch("/dashboard/projects/{$this->project->uuid}", [...$settings, 'timezone' => 'Mars/Olympus'])->assertSessionHasErrors('timezone');
        $this->patch("/dashboard/projects/{$this->project->uuid}", [...$settings, 'timezone' => 'America/New_York'])->assertSessionHasNoErrors();
        $this->assertSame(1, $scheduler->dispatchDue(Carbon::parse('2026-12-01 13:00:00', 'UTC')));
    }

    public function test_functions_upload_and_read_files_with_the_same_limits_as_apps(): void
    {
        Storage::fake((string) config('uploads.disk'));
        $this->patch('/dashboard/services/storage', ['enabled' => true]);
        $ada = $this->project->authUsers()->create(['email' => 'ada@example.com']);

        $this->deploy('vignette', <<<'TS'
            const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
            export default async (req: Request, ctx: any) => {
                const { uid } = await req.json();
                const bytes = Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0));
                const file = await ctx.admin.files.upload('pixel.png', bytes, { owner: uid });
                const read = await ctx.admin.files.read(file.id);
                let refused = null;
                try { await ctx.admin.files.upload('notes.txt', 'texte brut'); } catch (e) { refused = (e as Error).message; }
                return { file, same: read.data.length === bytes.length && read.data[1] === 0x50, refused };
            };
            TS);
        $this->deploy('compter', <<<'TS'
            export default async (_req: Request, ctx: any) => {
                await ctx.admin.collection('envois').add({ nom: ctx.event.file.name, owner: ctx.event.file.owner });
            };
            TS, 'storage.file.uploaded');

        $this->flushHeaders();
        $response = $this->withHeaders(['X-Project-Key' => $this->publicKey])->postJson('/api/v1/functions/vignette', ['uid' => $ada->uuid])->assertOk();

        $response->assertJson(['file' => ['name' => 'pixel.png', 'type' => 'image/png', 'owner' => $ada->uuid], 'same' => true]);
        $this->assertNotNull($response->json('refused'));
        $file = $this->project->files()->firstOrFail();
        Storage::disk((string) config('uploads.disk'))->assertExists($file->path);
        $this->assertSame([['nom' => 'pixel.png', 'owner' => $ada->uuid]], collect($this->documents('envois'))->pluck('data')->all());
    }

    public function test_a_large_file_goes_through_the_admin_channel(): void
    {
        Storage::fake((string) config('uploads.disk'));
        $this->patch('/dashboard/services/storage', ['enabled' => true]);
        $this->project->forceFill(['storage_quota_bytes' => 50 * 1024 * 1024])->save();

        $this->deploy('rapport', <<<'TS'
            export default async (_req: Request, ctx: any) => {
                const bytes = new Uint8Array(8 * 1024 * 1024).fill(32);
                bytes.set(new TextEncoder().encode('%PDF-1.4\n'));
                const file = await ctx.admin.files.upload('rapport.pdf', bytes);
                const read = await ctx.admin.files.read(file.id);
                return { size: file.size, type: file.type, read: read.data.length };
            };
            TS);

        $this->flushHeaders();
        $this->withHeaders(['X-Project-Key' => $this->publicKey])->postJson('/api/v1/functions/rapport')
            ->assertOk()->assertJson(['size' => 8 * 1024 * 1024, 'type' => 'application/pdf', 'read' => 8 * 1024 * 1024]);
    }
}
