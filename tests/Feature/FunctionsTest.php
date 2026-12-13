<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use App\Services\Functions\FunctionRunner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Functions run for real in an isolated Node (or Deno) process. */
class FunctionsTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $publicKey;

    protected function setUp(): void
    {
        parent::setUp();
        config(['baas.functions.path' => storage_path('framework/testing/functions-'.uniqid())]);

        if (app(FunctionRunner::class)->runtime() === null) {
            $this->markTestSkipped('Ni Deno ni Node 22.6+ ne sont installés.');
        }

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'Boutique']);
        $this->project = $owner->projects()->firstOrFail();
        $this->patch('/dashboard/services/functions', ['enabled' => true]);
        $this->publicKey = $this->project->plainApiKey('public');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory((string) config('baas.functions.path'));
        parent::tearDown();
    }

    private function deploy(string $name, string $code, string $access = 'key', ?int $timeout = null): void
    {
        $this->post('/dashboard/functions', ['name' => $name, 'code' => $code, 'access' => $access, 'timeout' => $timeout])->assertSessionHasNoErrors();
    }

    private function invokeFn(string $name, array $body = [], ?string $token = null): TestResponse
    {
        $this->flushHeaders();

        return $this->withHeaders(['X-Project-Key' => $this->publicKey, ...($token ? ['Authorization' => "Bearer {$token}"] : [])])
            ->postJson("/api/v1/functions/{$name}", $body);
    }

    public function test_a_function_answers_with_the_caller_and_its_logs_are_kept(): void
    {
        $this->deploy('bonjour', <<<'TS'
            console.log('chargée');
            export default async (req: Request, ctx: any) => {
                const { name } = await req.json();
                console.log('appel de', ctx.user?.email ?? 'visiteur', { roles: ctx.user?.roles });
                return Response.json({ message: `Bonjour ${name}`, user: ctx.user?.email ?? null, roles: ctx.user?.roles ?? [], url: new URL(req.url).pathname });
            };
            TS);

        $this->invokeFn('bonjour', ['name' => 'Ada'])->assertOk()->assertJson(['message' => 'Bonjour Ada', 'user' => null, 'url' => '/bonjour']);

        $ada = $this->project->authUsers()->create(['email' => 'ada@example.com']);
        $ada->forceFill(['roles' => ['admin']])->save();
        $token = $ada->createToken('auth-session:test', ['*'], now()->addDay())->plainTextToken;
        $this->invokeFn('bonjour', ['name' => 'Ada'], $token)->assertOk()->assertJson(['user' => 'ada@example.com', 'roles' => ['admin']]);

        $run = $this->project->functions()->firstOrFail()->runs()->latest('id')->firstOrFail();
        $this->assertSame(200, $run->status);
        $this->assertSame("user:{$ada->uuid}", $run->caller);
        $this->assertStringContainsString('[log] chargée', $run->logs);
        $this->assertStringContainsString('[log] appel de ada@example.com {"roles":["admin"]}', $run->logs);
    }

    public function test_secrets_reach_the_function_but_never_the_console(): void
    {
        $this->put('/dashboard/functions/secrets', ['name' => 'stripe_key', 'value' => 'sk_test_123'])->assertSessionHasNoErrors();
        $this->put('/dashboard/functions/secrets', ['name' => 'NODE_OPTIONS', 'value' => '--allow-fs-read=*'])->assertSessionHasErrors('name');
        $this->put('/dashboard/functions/secrets', ['name' => 'CLOUDBASE_URL', 'value' => 'x'])->assertSessionHasErrors('name');

        $this->deploy('secret', <<<'TS'
            export default () => Response.json({
                deno: Deno.env.get('STRIPE_KEY'),
                url: Deno.env.get('CLOUDBASE_URL'),
                appKey: Deno.env.get('APP_KEY') ?? null,
                dbPassword: Deno.env.get('DB_PASSWORD') ?? null,
            });
            TS);

        $this->invokeFn('secret')->assertOk()->assertJson(['deno' => 'sk_test_123', 'appKey' => null, 'dbPassword' => null])
            ->assertJsonPath('url', rtrim(config('app.url'), '/'));

        $this->get('/dashboard/functions')->assertInertia(fn ($page) => $page
            ->where('operator', false) // runtime details are for the host, not for developers
            ->where('secrets.0.name', 'STRIPE_KEY')
            ->missing('secrets.0.value'));
        $this->assertStringNotContainsString('sk_test_123', (string) $this->project->secrets()->first()->getRawOriginal('value'), 'Encrypted at rest.');
    }

    public function test_function_code_is_isolated_from_the_server(): void
    {
        $this->deploy('intrus', <<<'TS'
            export default async () => {
                const tries: Record<string, string> = {};
                const attempt = async (label: string, fn: () => unknown) => {
                    try { await fn(); tries[label] = 'AUTORISÉ'; } catch (e) { tries[label] = 'refusé'; }
                };
                const fs = await import('node:fs').catch(() => null);
                await attempt('lire /etc/hosts', () => fs ? fs.readFileSync('/etc/hosts') : Deno.readTextFileSync('/etc/hosts'));
                await attempt('écrire', () => fs ? fs.writeFileSync('/tmp/cloudbase-intrus', 'x') : Deno.writeTextFileSync('/tmp/cloudbase-intrus', 'x'));
                await attempt('lancer une commande', async () => (await import('node:child_process')).execSync('id'));
                return Response.json(tries);
            };
            TS);

        $this->invokeFn('intrus')->assertOk()->assertExactJson([
            'lire /etc/hosts' => 'refusé',
            'écrire' => 'refusé',
            'lancer une commande' => 'refusé',
        ]);
    }

    public function test_errors_timeouts_and_access_modes(): void
    {
        $this->deploy('boum', "export default () => { throw new Error('Paiement refusé'); };");
        $this->invokeFn('boum')->assertStatus(500)->assertJsonPath('code', 'function_error')->assertJsonPath('message', 'Error: Paiement refusé');

        $this->deploy('lente', 'export default () => { while (true) {} };', timeout: 1);
        $this->invokeFn('lente')->assertStatus(504)->assertJsonPath('code', 'function_timeout');

        $this->deploy('privee', 'export default (req: Request, ctx: any) => ({ email: ctx.user.email });', 'user');
        $this->invokeFn('privee')->assertUnauthorized();

        $this->deploy('webhook', 'export default async (req: Request) => ({ recu: (await req.json()).type });', 'public');
        $this->flushHeaders();
        $this->postJson("/api/v1/hooks/{$this->project->uuid}/webhook", ['type' => 'payment.succeeded'])->assertOk()->assertJson(['recu' => 'payment.succeeded']);
        $this->postJson("/api/v1/hooks/{$this->project->uuid}/boum")->assertNotFound();
        $this->postJson('/api/v1/functions/webhook')->assertUnauthorized();
        $this->invokeFn('inconnue')->assertNotFound();

        $this->patch('/dashboard/services/functions', ['enabled' => false]);
        $this->invokeFn('webhook', ['type' => 'x'])->assertForbidden()->assertJsonPath('code', 'service_disabled');
    }

    public function test_supabase_style_deno_serve_and_plain_objects(): void
    {
        $this->deploy('style-supabase', <<<'TS'
            Deno.serve(async (req: Request) => new Response('ok ' + req.method, { status: 201, headers: { 'X-Mon-En-Tete': 'oui' } }));
            TS);
        $this->invokeFn('style-supabase')->assertStatus(201)->assertSee('ok POST')->assertHeader('X-Mon-En-Tete', 'oui');

        // The server key is never handed to user code.
        $this->deploy('en-tetes', "export default (req: Request) => ({ auth: req.headers.get('authorization'), key: req.headers.get('x-project-key') });");
        $this->flushHeaders();
        $this->withToken($this->project->plainApiKey('secret'))->postJson('/api/v1/functions/en-tetes')->assertOk()->assertExactJson(['auth' => null, 'key' => null]);
    }

    public function test_the_console_deploys_versions_and_tests_as_a_user(): void
    {
        $this->post('/dashboard/functions', ['name' => 'Mauvais Nom', 'code' => 'x', 'access' => 'key'])->assertSessionHasErrors('name');

        $this->deploy('qui', 'export default (req: Request, ctx: any) => ({ v: 1, user: ctx.user?.email ?? null });');
        $function = $this->project->functions()->firstOrFail();
        $this->post('/dashboard/functions', ['id' => $function->id, 'name' => 'qui', 'code' => 'export default (req: Request, ctx: any) => ({ v: 2, user: ctx.user?.email ?? null });', 'access' => 'key']);
        $this->assertSame(2, $function->refresh()->version);

        $this->project->authUsers()->create(['email' => 'ada@example.com']);
        $this->post("/dashboard/functions/{$function->id}/test", ['method' => 'POST', 'body' => '{}', 'as_user' => 'ada@example.com'])
            ->assertSessionHas('function_test', fn (array $test) => $test['status'] === 200 && json_decode($test['body'], true) === ['v' => 2, 'user' => 'ada@example.com']);
        $this->post("/dashboard/functions/{$function->id}/test", ['method' => 'POST', 'as_user' => 'inconnu@example.com'])->assertSessionHasErrors('as_user');

        $this->delete("/dashboard/functions/{$function->id}")->assertSessionHas('success');
        $this->assertDirectoryDoesNotExist(config('baas.functions.path')."/{$this->project->uuid}/qui");
    }

    public function test_projects_created_before_functions_existed_can_enable_them(): void
    {
        // As for projects made before the service was added to the platform.
        $this->project->services()->where('service', 'functions')->delete();

        $this->patch('/dashboard/services/functions', ['enabled' => true])->assertSessionHas('success');
        $this->assertTrue($this->project->refresh()->isServiceEnabled('functions'));
        $this->patch('/dashboard/services/inconnu', ['enabled' => true])->assertNotFound();
    }
}
