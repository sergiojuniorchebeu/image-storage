<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use App\Services\ProjectDatabaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Firebase-style use of Storage and Database from apps (public key + end-user session). */
class ClientAccessTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $publicKey;

    private string $secretKey;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config(['uploads.disk' => 'public', 'baas.database_path' => storage_path('framework/testing/baas-'.uniqid())]);

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'App']);
        $this->project = $owner->projects()->firstOrFail();

        // Just switch services on, as in Firebase.
        $this->patch('/dashboard/services/storage', ['enabled' => true]);
        $this->patch('/dashboard/services/database', ['enabled' => true]);

        $this->publicKey = $this->project->plainApiKey('public');
        $this->secretKey = $this->project->plainApiKey('secret');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory((string) config('baas.database_path'));
        parent::tearDown();
    }

    private function endUser(string $email): array
    {
        $user = $this->project->authUsers()->create(['email' => $email]);

        return [$user, $user->createToken('session')->plainTextToken];
    }

    private function asUser(string $token): static
    {
        $this->flushHeaders();

        return $this->withHeaders(['X-Project-Key' => $this->publicKey, 'Authorization' => "Bearer {$token}"]);
    }

    private function asServer(): static
    {
        $this->flushHeaders();

        return $this->withHeaders(['Authorization' => "Bearer {$this->secretKey}"]);
    }

    private function rules(string $service, string $mode): void
    {
        $this->patch("/dashboard/services/{$service}/access", ['mode' => $mode])->assertSessionHas('success');
    }

    public function test_a_new_project_is_ready_without_any_setup(): void
    {
        $this->assertStringStartsWith('pk_live_', $this->publicKey);
        $this->assertStringStartsWith('sk_live_', $this->secretKey);

        $storage = $this->project->service('storage');
        $this->assertSame('test', $storage->client_access);
        $this->assertTrue($storage->client_access_expires_at->between(now()->addDays(29), now()->addDays(31)));
        // The base type stays a choice in the console: nothing is created yet.
        $this->assertSame(0, $this->project->databases()->count());
        $this->get('/dashboard/databases')->assertInertia(fn ($page) => $page->has('databases', 0));
    }

    public function test_documents_create_a_collections_base_only_when_none_was_chosen(): void
    {
        [, $token] = $this->endUser('ada@example.com');

        $this->asUser($token)->postJson('/api/v1/db/notes/documents', ['data' => ['a' => 1]])->assertCreated();
        $this->assertSame(['collections'], $this->project->databases()->pluck('engine')->all());
    }

    public function test_documents_on_a_sql_base_become_real_tables(): void
    {
        $this->post('/dashboard/databases', ['name' => 'Production', 'engine' => 'sqlite'])->assertSessionHasNoErrors();
        $database = $this->project->databases()->firstOrFail();
        [$ada, $token] = $this->endUser('ada@example.com');

        $id = $this->asUser($token)->postJson('/api/v1/db/notes/documents', ['data' => ['text' => 'Bonjour', 'done' => false, 'tags' => ['a', 'b'], 'likes' => 3]])
            ->assertCreated()
            ->assertJsonPath('data.owner', $ada->uuid)
            ->assertJsonPath('data.data', ['text' => 'Bonjour', 'done' => false, 'tags' => ['a', 'b'], 'likes' => 3])
            ->json('data.id');

        // A plain SQL table, with one column per field, for the SQL editor.
        $this->assertSame(['sqlite'], $this->project->databases()->pluck('engine')->all());
        $table = collect(app(ProjectDatabaseService::class)->tables($database))->firstWhere('name', 'notes');
        $this->assertSame(['id', 'owner', 'created_at', 'updated_at', 'text', 'done', 'tags', 'likes'], array_column($table['columns'], 'name'));
        $this->post("/dashboard/databases/{$database->uuid}/query", ['sql' => 'SELECT text, done FROM notes'])->assertSessionHasNoErrors();

        // New fields add columns; merge, replace and delete work as on Collections.
        $this->asUser($token)->patchJson("/api/v1/db/notes/documents/{$id}", ['data' => ['done' => true, 'color' => 'bleu']])
            ->assertOk()->assertJsonPath('data.data.done', true)->assertJsonPath('data.data.color', 'bleu')->assertJsonPath('data.data.text', 'Bonjour');
        $this->asUser($token)->putJson("/api/v1/db/notes/documents/{$id}", ['data' => ['text' => 'Remplacé']])
            ->assertOk()->assertJsonPath('data.data', ['text' => 'Remplacé', 'done' => null, 'tags' => null, 'likes' => null, 'color' => null]);
        $this->asUser($token)->getJson('/api/v1/db/notes/documents')->assertOk()->assertJsonPath('meta.total', 1);
        $this->asUser($token)->postJson('/api/v1/db/notes/documents', ['data' => ['id' => 'x']])->assertStatus(422);
        $this->asUser($token)->postJson('/api/v1/db/notes/documents', ['data' => ['mauvais nom' => 1]])->assertStatus(422);
        $this->asUser($token)->deleteJson("/api/v1/db/notes/documents/{$id}")->assertNoContent();
        $this->asUser($token)->getJson("/api/v1/db/notes/documents/{$id}")->assertNotFound();
        $this->asUser($token)->getJson('/api/v1/db/inconnue/documents')->assertOk()->assertJsonPath('meta.total', 0);
    }

    public function test_sql_tables_made_by_hand_and_owner_rules(): void
    {
        $this->post('/dashboard/databases', ['name' => 'Production', 'engine' => 'sqlite']);
        $database = $this->project->databases()->firstOrFail();
        app(ProjectDatabaseService::class)->connection($database)->exec('CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL)');
        $this->rules('database', 'owner');
        [, $adaToken] = $this->endUser('ada@example.com');
        [, $bobToken] = $this->endUser('bob@example.com');

        $id = $this->asUser($adaToken)->postJson('/api/v1/db/posts/documents', ['data' => ['title' => 'Mon article']])
            ->assertCreated()->assertJsonPath('data.data.title', 'Mon article')->json('data.id');
        $this->assertSame('1', $id);

        $this->asUser($bobToken)->getJson('/api/v1/db/posts/documents')->assertJsonPath('meta.total', 0);
        $this->asUser($bobToken)->patchJson("/api/v1/db/posts/documents/{$id}", ['data' => ['title' => 'Piraté']])->assertNotFound();
        $this->asUser($adaToken)->getJson("/api/v1/db/posts/documents/{$id}")->assertOk()->assertJsonPath('data.data.title', 'Mon article');
    }

    public function test_apps_use_storage_in_test_mode_and_files_keep_their_author(): void
    {
        [$ada, $adaToken] = $this->endUser('ada@example.com');
        [, $bobToken] = $this->endUser('bob@example.com');

        $this->asUser($adaToken)->post('/api/v1/files', ['file' => UploadedFile::fake()->create('cv.pdf', 10, 'application/pdf')])
            ->assertCreated()->assertJsonPath('data.project_auth_user_id', $ada->id);

        // Test mode: every signed-in user sees everything.
        $this->asUser($bobToken)->getJson('/api/v1/files')->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_owner_rules_isolate_each_users_files(): void
    {
        $this->rules('storage', 'owner');
        [, $adaToken] = $this->endUser('ada@example.com');
        [, $bobToken] = $this->endUser('bob@example.com');

        $id = $this->asUser($adaToken)->post('/api/v1/files', ['file' => UploadedFile::fake()->create('cv.pdf', 10, 'application/pdf')])->json('data.id');

        $this->asUser($bobToken)->getJson('/api/v1/files')->assertOk()->assertJsonCount(0, 'data');
        $this->asUser($bobToken)->deleteJson("/api/v1/files/{$id}")->assertNotFound();
        $this->asUser($adaToken)->getJson('/api/v1/files')->assertJsonCount(1, 'data');
        $this->asServer()->getJson('/api/v1/files')->assertJsonCount(1, 'data');
        $this->asUser($adaToken)->deleteJson("/api/v1/files/{$id}")->assertNoContent();
    }

    public function test_locked_and_expired_rules_refuse_apps_but_not_servers(): void
    {
        [, $token] = $this->endUser('ada@example.com');

        $this->rules('storage', 'locked');
        $this->asUser($token)->getJson('/api/v1/files')->assertForbidden()->assertJsonPath('code', 'rules_denied');
        $this->asServer()->getJson('/api/v1/files')->assertOk();

        $this->rules('storage', 'test');
        $this->travel(31)->days();
        $fresh = $this->project->authUsers()->firstOrFail()->createToken('fresh')->plainTextToken;
        $this->asUser($fresh)->getJson('/api/v1/files')->assertForbidden()->assertJsonPath('code', 'rules_expired');
    }

    public function test_apps_need_a_signed_in_user(): void
    {
        $this->flushHeaders();
        $this->withHeaders(['X-Project-Key' => $this->publicKey])
            ->getJson('/api/v1/files')->assertUnauthorized()->assertJsonPath('code', 'invalid_session');
    }

    public function test_documents_like_firestore(): void
    {
        [$ada, $token] = $this->endUser('ada@example.com');

        $id = $this->asUser($token)->postJson('/api/v1/db/notes/documents', ['data' => ['title' => 'Idée', 'done' => false]])
            ->assertCreated()->assertJsonPath('data.owner', $ada->uuid)->json('data.id');

        $this->assertSame(1, $this->project->databases()->first()->collections()->where('slug', 'notes')->count(), 'Collection created on first write.');

        $this->asUser($token)->getJson('/api/v1/db/notes/documents')->assertOk()->assertJsonPath('meta.total', 1);
        $this->asUser($token)->patchJson("/api/v1/db/notes/documents/{$id}", ['data' => ['done' => true]])
            ->assertOk()->assertJsonPath('data.data', ['title' => 'Idée', 'done' => true]);
        $this->asUser($token)->putJson("/api/v1/db/notes/documents/{$id}", ['data' => ['title' => 'Remplacé']])
            ->assertOk()->assertJsonPath('data.data', ['title' => 'Remplacé']);
        $this->asUser($token)->getJson("/api/v1/db/notes/documents/{$id}")->assertOk();
        $this->asUser($token)->deleteJson("/api/v1/db/notes/documents/{$id}")->assertNoContent();
        $this->asUser($token)->getJson("/api/v1/db/notes/documents/{$id}")->assertNotFound();

        $this->asUser($token)->getJson('/api/v1/db/inconnue/documents')->assertOk()->assertJsonPath('meta.total', 0);
        $this->asUser($token)->postJson('/api/v1/db/notes/documents', ['data' => [1, 2]])->assertStatus(422);
    }

    public function test_owner_rules_isolate_documents(): void
    {
        $this->rules('database', 'owner');
        [, $adaToken] = $this->endUser('ada@example.com');
        [, $bobToken] = $this->endUser('bob@example.com');

        $id = $this->asUser($adaToken)->postJson('/api/v1/db/notes/documents', ['data' => ['title' => 'Privé']])->json('data.id');

        $this->asUser($bobToken)->getJson('/api/v1/db/notes/documents')->assertJsonPath('meta.total', 0);
        $this->asUser($bobToken)->patchJson("/api/v1/db/notes/documents/{$id}", ['data' => ['title' => 'Piraté']])->assertNotFound();
        $this->asUser($bobToken)->deleteJson("/api/v1/db/notes/documents/{$id}")->assertNotFound();
        $this->asServer()->getJson('/api/v1/db/notes/documents')->assertJsonPath('meta.total', 1);
        $this->asUser($adaToken)->getJson("/api/v1/db/notes/documents/{$id}")->assertOk()->assertJsonPath('data.data.title', 'Privé');
    }
}
