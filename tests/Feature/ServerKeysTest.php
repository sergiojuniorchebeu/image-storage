<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

/** Named server keys: limited rights, expiry, revocation and a journal. */
class ServerKeysTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    protected function setUp(): void
    {
        parent::setUp();
        config(['baas.database_path' => storage_path('framework/testing/databases-'.uniqid())]);

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'Boutique']);
        $this->project = $owner->projects()->firstOrFail();
        $this->patch('/dashboard/services/database', ['enabled' => true]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory((string) config('baas.database_path'));
        parent::tearDown();
    }

    private function createKey(array $data): string
    {
        $this->post('/dashboard/api-keys/server', $data)->assertSessionHasNoErrors();

        return (string) session('new_server_key');
    }

    public function test_a_read_only_key_reads_but_cannot_write_and_every_call_is_logged(): void
    {
        $key = $this->createKey(['name' => 'Statistiques', 'scopes' => ['database.read', 'inconnu']]);
        $this->assertStringStartsWith('sk_live_', $key);
        $model = $this->project->apiKeys()->where('named', true)->firstOrFail();
        $this->assertSame(['database.read'], $model->scopes);
        $this->assertNull($model->encrypted_key, 'Une clé nommée ne se réaffiche jamais.');

        $headers = ['Authorization' => "Bearer {$key}"];
        $this->withHeaders($headers)->getJson('/api/v1/db/articles/documents')->assertOk();
        $this->withHeaders($headers)->postJson('/api/v1/db/articles/documents', ['data' => ['titre' => 'x']])
            ->assertForbidden()->assertJson(['code' => 'scope_denied']);
        $this->withHeaders($headers)->postJson('/api/v1/admin/seed', [])->assertForbidden();
        $this->withHeaders($headers)->getJson('/api/v1/databases')->assertOk();

        $this->assertSame(
            [['GET', '/api/v1/db/articles/documents', 200], ['POST', '/api/v1/db/articles/documents', 403], ['POST', '/api/v1/admin/seed', 403], ['GET', '/api/v1/databases', 200]],
            $model->logs()->orderBy('id')->get()->map(fn ($log) => [$log->method, $log->path, $log->status])->all(),
        );

        $this->get('/dashboard/api-keys')->assertInertia(fn ($page) => $page
            ->where('serverKeys.0.name', 'Statistiques')
            ->where('serverKeys.0.calls_today', 4)
            ->has('serverKeys.0.logs', 4));
    }

    public function test_full_access_keys_revocation_expiry_and_the_default_pair(): void
    {
        $full = $this->createKey(['name' => 'Back-end', 'full_access' => true]);
        $expiring = $this->createKey(['name' => 'Script', 'full_access' => true, 'expires_in_days' => 7]);
        $this->post('/dashboard/api-keys/server', ['name' => 'Vide', 'scopes' => []])->assertSessionHasErrors('scopes');

        $this->withHeaders(['Authorization' => "Bearer {$full}"])->postJson('/api/v1/db/articles/documents', ['data' => ['titre' => 'x']])->assertCreated();

        // Regenerating the default keys leaves named keys alone.
        $this->post('/dashboard/token');
        $this->flushHeaders();
        $this->withHeaders(['Authorization' => "Bearer {$full}"])->getJson('/api/v1/db/articles/documents')->assertOk();

        $this->travel(8)->days();
        $this->flushHeaders();
        $this->withHeaders(['Authorization' => "Bearer {$expiring}"])->getJson('/api/v1/db/articles/documents')->assertUnauthorized();
        $this->travelBack();

        $id = $this->project->apiKeys()->where('name', 'Back-end')->value('id');
        $this->delete("/dashboard/api-keys/server/{$id}")->assertSessionHas('success');
        $this->flushHeaders();
        $this->withHeaders(['Authorization' => "Bearer {$full}"])->getJson('/api/v1/db/articles/documents')->assertUnauthorized();

        $this->assertNotNull($this->project->plainApiKey('secret'), 'La clé serveur par défaut reste affichable.');
    }
}
