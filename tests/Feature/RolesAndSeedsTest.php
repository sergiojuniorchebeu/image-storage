<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Models\User;
use App\Services\ProjectDatabaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class RolesAndSeedsTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $publicKey;

    private string $secretKey;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        config(['baas.database_path' => storage_path('framework/testing/baas-'.uniqid())]);

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'Blog']);
        $this->project = $owner->projects()->firstOrFail();
        foreach (['auth', 'database'] as $service) {
            $this->patch("/dashboard/services/{$service}", ['enabled' => true]);
        }
        $this->project->authProvider('email_password')->forceFill(['settings' => ['require_email_verification' => false, 'password_min_length' => 8]])->save();
        $this->publicKey = $this->project->plainApiKey('public');
        $this->secretKey = $this->project->plainApiKey('secret');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory((string) config('baas.database_path'));
        parent::tearDown();
    }

    private function app(?string $token = null): static
    {
        $this->flushHeaders();

        return $this->withHeaders(['X-Project-Key' => $this->publicKey, ...($token ? ['Authorization' => "Bearer {$token}"] : [])]);
    }

    private function server(): static
    {
        $this->flushHeaders();

        return $this->withHeaders(['Authorization' => "Bearer {$this->secretKey}"]);
    }

    private function signIn(string $email, string $password = 'motdepasse'): string
    {
        return $this->app()->postJson('/api/v1/auth/login', ['email' => $email, 'password' => $password])->assertOk()->json('data.access_token');
    }

    // --- Roles ------------------------------------------------------------

    public function test_roles_are_defined_in_the_console_and_given_at_sign_up(): void
    {
        $this->put('/dashboard/auth/roles', ['roles' => ['admin', 'editor', 'member'], 'default_roles' => ['member']])->assertSessionHasNoErrors();
        $this->put('/dashboard/auth/roles', ['roles' => ['Bad Name'], 'default_roles' => []])->assertSessionHasErrors('roles');
        $this->put('/dashboard/auth/roles', ['roles' => ['admin'], 'default_roles' => ['ghost']])->assertSessionHasErrors('default_roles');

        $this->app()->postJson('/api/v1/auth/signup', ['email' => 'ada@example.com', 'password' => 'motdepasse'])
            ->assertCreated()->assertJsonPath('data.user.roles', ['member']);

        $ada = $this->project->authUsers()->firstOrFail();
        $this->put("/dashboard/auth/users/{$ada->uuid}/roles", ['roles' => ['editor', 'member']])->assertSessionHasNoErrors();
        $this->put("/dashboard/auth/users/{$ada->uuid}/roles", ['roles' => ['ghost']])->assertSessionHasErrors('roles');
        $this->app($this->signIn('ada@example.com'))->getJson('/api/v1/auth/me')->assertJsonPath('data.user.roles', ['editor', 'member']);

        // Removing a role from the project takes it away from everyone.
        $this->put('/dashboard/auth/roles', ['roles' => ['admin', 'member'], 'default_roles' => ['member']]);
        $this->assertSame(['member'], $ada->refresh()->roleList());
        $this->get('/dashboard/auth')->assertInertia(fn ($page) => $page->where('roles', ['admin', 'member'])->where('users.0.roles', ['member']));
    }

    public function test_rules_read_roles_on_every_request(): void
    {
        $this->patch('/dashboard/services/database/access', ['mode' => 'custom', 'rules' => json_encode([
            'articles' => ['read' => 'true', 'write' => "auth != null && ('editor' in auth.roles || 'admin' in auth.roles)"],
        ])])->assertSessionHasNoErrors();
        $this->put('/dashboard/auth/roles', ['roles' => ['admin', 'editor'], 'default_roles' => []]);
        $ada = $this->project->authUsers()->create(['email' => 'ada@example.com', 'password' => 'motdepasse']);
        $token = $this->signIn('ada@example.com');

        $this->app($token)->postJson('/api/v1/db/articles/documents', ['data' => ['title' => 'x']])->assertForbidden();

        // A server grants the role: it applies to the very next request.
        $this->server()->putJson("/api/v1/admin/users/{$ada->uuid}/roles", ['roles' => ['editor']])->assertOk()->assertJsonPath('data.user.roles', ['editor']);
        $this->app($token)->postJson('/api/v1/db/articles/documents', ['data' => ['title' => 'x']])->assertCreated();
        $this->app()->getJson('/api/v1/db/articles/documents')->assertJsonPath('meta.total', 1);

        // Apps cannot touch roles.
        $this->app($token)->putJson("/api/v1/admin/users/{$ada->uuid}/roles", ['roles' => ['admin']])->assertUnauthorized();
        $this->server()->putJson("/api/v1/admin/users/{$ada->uuid}/roles", ['roles' => ['ghost']])->assertStatus(422);
    }

    // --- Seeds ------------------------------------------------------------

    private function seedJson(): array
    {
        return [
            'roles' => ['admin', 'editor'],
            'users' => [
                ['ref' => 'ada', 'email' => 'ada@example.com', 'password' => 'motdepasse', 'name' => 'Ada', 'roles' => ['admin']],
                ['ref' => 'bob', 'email' => 'bob@example.com', 'password' => 'motdepasse', 'roles' => ['editor']],
            ],
            'collections' => [
                'articles' => [
                    ['owner' => '@ada', 'data' => ['title' => 'Bienvenue', 'reviewer' => '@bob', 'tags' => ['a']]],
                    ['owner' => '@bob', 'data' => ['title' => 'Brouillon']],
                    ['title' => 'Sans auteur'],
                ],
            ],
        ];
    }

    public function test_a_seed_creates_users_with_roles_and_their_documents(): void
    {
        $this->post('/dashboard/seeds', ['name' => 'demo', 'content' => json_encode($this->seedJson())])->assertSessionHasNoErrors();
        $seed = $this->project->seeds()->firstOrFail();

        $this->post("/dashboard/seeds/{$seed->id}/run")->assertSessionHasNoErrors()->assertSessionHas('success');

        $ada = $this->project->authUsers()->where('email', 'ada@example.com')->firstOrFail();
        $bob = $this->project->authUsers()->where('email', 'bob@example.com')->firstOrFail();
        $this->assertSame(['admin'], $ada->roleList());
        $this->assertNotNull($ada->email_verified_at);
        $this->assertSame(['admin', 'editor'], $this->project->refresh()->roles());

        // Seeded passwords work, owners and "@ref" values point at the users.
        $token = $this->signIn('ada@example.com');
        $documents = collect($this->app($token)->getJson('/api/v1/db/articles/documents?per_page=50')->assertJsonPath('meta.total', 3)->json('data'));
        $welcome = $documents->firstWhere('data.title', 'Bienvenue');
        $this->assertSame($ada->uuid, $welcome['owner']);
        $this->assertSame($bob->uuid, $welcome['data']['reviewer']);
        $this->assertNull($documents->firstWhere('data.title', 'Sans auteur')['owner']);

        // Running again: no duplicate users, documents replaced.
        $this->post("/dashboard/seeds/{$seed->id}/run")->assertSessionHasNoErrors();
        $this->assertSame(2, $this->project->authUsers()->count());
        $this->assertSame(3, $seed->refresh()->last_result['documents']);
        $this->assertSame(3, $seed->last_result['documents_replaced']);
        $this->app($token)->getJson('/api/v1/db/articles/documents')->assertJsonPath('meta.total', 3);
    }

    public function test_real_users_are_never_modified_and_reset_only_removes_seeded_data(): void
    {
        $real = $this->project->authUsers()->create(['email' => 'ada@example.com', 'password' => 'mon-vrai-mdp', 'name' => 'Vraie Ada']);
        $token = $this->signIn('ada@example.com', 'mon-vrai-mdp');
        $this->app($token)->postJson('/api/v1/db/articles/documents', ['data' => ['title' => 'Mon vrai article']])->assertCreated();

        $this->post('/dashboard/seeds', ['name' => 'demo', 'content' => json_encode($this->seedJson())]);
        $seed = $this->project->seeds()->firstOrFail();
        $this->post("/dashboard/seeds/{$seed->id}/run")->assertSessionHasNoErrors();

        $this->assertSame('Vraie Ada', $real->refresh()->name, 'A real account found by e-mail is left as is.');
        $this->assertSame(1, $seed->refresh()->last_result['users_kept']);
        $this->flushHeaders();
        $this->get('/dashboard/seeds')->assertInertia(fn ($page) => $page->where('realUsers', 1)->where('seeds.0.users_count', 1)->where('seeds.0.documents_count', 3));

        $this->post("/dashboard/seeds/{$seed->id}/reset")->assertSessionHas('success');
        $this->assertModelExists($real);
        $this->assertNull($this->project->authUsers()->where('email', 'bob@example.com')->first());
        $this->app($token)->getJson('/api/v1/db/articles/documents')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.data.title', 'Mon vrai article');
        Mail::assertNothingSent();
    }

    public function test_invalid_seeds_are_explained(): void
    {
        $bad = [
            'users' => [
                ['ref' => 'ada', 'email' => 'pas-un-email', 'roles' => ['ghost']],
                ['ref' => 'ada', 'email' => 'bob@example.com', 'password' => 'court'],
            ],
            'collections' => ['articles' => [['owner' => '@inconnu', 'data' => ['x' => 1]]], 'Bad Name' => []],
            'extra' => true,
        ];
        $response = $this->post('/dashboard/seeds', ['name' => 'demo', 'content' => json_encode($bad)])->assertSessionHasErrors('content');
        $message = session('errors')->first('content');
        foreach (['extra', 'email', 'ghost', 'ada', 'au moins 8', '@ref', 'Bad Name'] as $needle) {
            $this->assertStringContainsString($needle, $message);
        }
        $this->post('/dashboard/seeds', ['name' => 'demo', 'content' => '{oops'])->assertSessionHasErrors('content');
        $this->assertSame(0, $this->project->seeds()->count());
    }

    public function test_export_gives_back_a_seed_that_runs(): void
    {
        $this->post('/dashboard/seeds', ['name' => 'demo', 'content' => json_encode($this->seedJson())]);
        $this->post('/dashboard/seeds/'.$this->project->seeds()->firstOrFail()->id.'/run');

        $export = $this->getJson('/dashboard/seeds/export')->assertOk()->json();
        $this->assertSame(['ada', 'bob'], array_column($export['users'], 'ref'));
        $this->assertArrayNotHasKey('password', $export['users'][0]);
        $this->assertCount(3, $export['collections']['articles']);
        $this->assertContains('@ada', array_column($export['collections']['articles'], 'owner'));
        $this->get('/dashboard/seeds/export?download=1')->assertHeader('Content-Disposition', 'attachment; filename="seed-blog.json"');
    }

    public function test_servers_seed_through_the_api_on_a_sql_base(): void
    {
        $this->post('/dashboard/databases', ['name' => 'Production', 'engine' => 'sqlite']);

        $this->server()->postJson('/api/v1/admin/seed', ['seed' => $this->seedJson()])
            ->assertOk()->assertJsonPath('data.users_created', 2)->assertJsonPath('data.documents', 3);
        $this->server()->postJson('/api/v1/admin/seed', ['seed' => $this->seedJson(), 'reset' => true])
            ->assertOk()->assertJsonPath('data.reset.users', 2)->assertJsonPath('data.users_created', 2);
        $this->server()->postJson('/api/v1/admin/seed', ['seed' => ['users' => [['email' => 'x']]]])
            ->assertStatus(422)->assertJsonPath('code', 'invalid_seed');
        $this->app()->postJson('/api/v1/admin/seed', ['seed' => $this->seedJson()])->assertUnauthorized();

        $database = $this->project->databases()->firstOrFail();
        $this->assertSame(3, (int) app(ProjectDatabaseService::class)->connection($database)->query('SELECT COUNT(*) FROM articles')->fetchColumn());
        $this->assertSame(2, ProjectAuthUser::query()->count());
    }
}
