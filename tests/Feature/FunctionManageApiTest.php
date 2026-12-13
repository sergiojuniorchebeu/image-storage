<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

/** /api/v1/manage: what the cloudbase CLI and CIs call. */
class FunctionManageApiTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $key;

    protected function setUp(): void
    {
        parent::setUp();
        config(['baas.functions.path' => storage_path('framework/testing/functions-'.uniqid())]);

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'CI']);
        $this->project = $owner->projects()->firstOrFail();
        $this->patch('/dashboard/services/functions', ['enabled' => true]);
        $this->post('/dashboard/api-keys/server', ['name' => 'GitHub Actions', 'scopes' => ['functions.manage']]);
        $this->key = (string) session('new_server_key');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory((string) config('baas.functions.path'));
        parent::tearDown();
    }

    private function manage(string $method, string $uri, array $body = [])
    {
        $this->flushHeaders();

        return $this->withHeaders(['Authorization' => "Bearer {$this->key}"])->json($method, "/api/v1/manage{$uri}", $body);
    }

    public function test_deploys_are_idempotent_and_versioned(): void
    {
        $code = 'export default () => ({ ok: true });';

        $this->manage('PUT', '/functions/bonjour', ['code' => $code])->assertCreated()
            ->assertJson(['changed' => true, 'data' => ['name' => 'bonjour', 'version' => 1, 'access' => 'key', 'url' => url('/api/v1/functions/bonjour')]]);
        $this->manage('PUT', '/functions/bonjour', ['code' => $code])->assertOk()->assertJson(['changed' => false, 'data' => ['version' => 1]]);
        $this->manage('PUT', '/functions/bonjour', ['code' => $code, 'access' => 'public'])->assertOk()
            ->assertJson(['changed' => true, 'data' => ['version' => 2, 'url' => url("/api/v1/hooks/{$this->project->uuid}/bonjour")]]);

        $this->manage('PUT', '/functions/matin', ['code' => $code, 'trigger' => 'schedule', 'trigger_filter' => '0 8 * * *'])->assertCreated()
            ->assertJson(['data' => ['trigger' => 'schedule', 'url' => null]])->assertJsonPath('data.next_run_at', fn ($next) => $next !== null);
        $this->manage('PUT', '/functions/matin', ['code' => $code, 'trigger' => 'schedule', 'trigger_filter' => '0  8 * * *'])->assertJson(['changed' => false]);
        $this->manage('PUT', '/functions/x', ['code' => $code, 'trigger' => 'schedule', 'trigger_filter' => 'jamais'])->assertUnprocessable();
        $this->manage('PUT', '/functions/Mauvais_Nom', ['code' => $code])->assertUnprocessable();

        $this->assertSame(['bonjour', 'matin'], array_column($this->manage('GET', '/functions')->json('data'), 'name'));
        $this->manage('GET', '/functions/bonjour/logs')->assertOk()->assertJson(['data' => []]);
        $this->manage('DELETE', '/functions/bonjour')->assertNoContent();
        $this->manage('DELETE', '/functions/bonjour')->assertNotFound();
    }

    public function test_secrets_are_set_listed_without_values_and_unset(): void
    {
        $this->manage('PUT', '/secrets/stripe_key', ['value' => 'sk_test_123'])->assertOk()->assertJson(['data' => ['name' => 'STRIPE_KEY']]);
        $this->manage('PUT', '/secrets/NODE_OPTIONS', ['value' => 'x'])->assertUnprocessable();

        $listed = $this->manage('GET', '/secrets')->assertOk();
        $this->assertSame(['STRIPE_KEY'], array_column($listed->json('data'), 'name'));
        $this->assertStringNotContainsString('sk_test_123', $listed->getContent());

        $this->manage('DELETE', '/secrets/stripe_key')->assertNoContent();
        $this->manage('DELETE', '/secrets/stripe_key')->assertNotFound();
    }

    public function test_keys_without_the_manage_right_and_project_keys_are_refused(): void
    {
        $this->post('/dashboard/api-keys/server', ['name' => 'Lecture', 'scopes' => ['database.read']]);
        $this->flushHeaders();
        $this->withHeaders(['Authorization' => 'Bearer '.session('new_server_key')])->getJson('/api/v1/manage/functions')
            ->assertForbidden()->assertJson(['code' => 'scope_denied']);

        $this->flushHeaders();
        $this->withHeaders(['X-Project-Key' => $this->project->plainApiKey('public')])->getJson('/api/v1/manage/functions')->assertUnauthorized();

        $this->patch('/dashboard/services/functions', ['enabled' => false]);
        $this->manage('GET', '/functions')->assertForbidden()->assertJson(['code' => 'service_disabled']);
    }
}
