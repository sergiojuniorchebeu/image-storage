<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Rules written in the console, applied to calls made with the project key. */
class SecurityRulesTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $projectKey;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config(['uploads.disk' => 'public', 'baas.database_path' => storage_path('framework/testing/baas-'.uniqid())]);

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'Blog']);
        $this->project = $owner->projects()->firstOrFail();
        $this->patch('/dashboard/services/storage', ['enabled' => true]);
        $this->patch('/dashboard/services/database', ['enabled' => true]);
        $this->projectKey = $this->project->plainApiKey('public');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory((string) config('baas.database_path'));
        parent::tearDown();
    }

    private function publish(string $service, array|string $rules): TestResponse
    {
        return $this->patch("/dashboard/services/{$service}/access", [
            'mode' => 'custom',
            'rules' => is_string($rules) ? $rules : json_encode($rules),
        ]);
    }

    private function app(?string $token = null): static
    {
        $this->flushHeaders();

        return $this->withHeaders(['X-Project-Key' => $this->projectKey, ...($token ? ['Authorization' => "Bearer {$token}"] : [])]);
    }

    private function token(string $email): array
    {
        $user = $this->project->authUsers()->create(['email' => $email]);

        return [$user, $user->createToken('session')->plainTextToken];
    }

    public function test_the_project_key_tells_which_services_are_on(): void
    {
        $this->app()->getJson('/api/v1/project')->assertOk()
            ->assertJsonPath('data.name', 'Blog')
            ->assertJsonPath('data.services.storage', true)
            ->assertJsonPath('data.services.database', true)
            ->assertJsonPath('data.services.push', false);
    }

    public function test_invalid_rules_are_refused_with_their_errors(): void
    {
        $this->publish('database', '{"notes": {"read": "user == 1"}}')->assertSessionHasErrors('rules');
        $this->publish('database', '{oops')->assertSessionHasErrors('rules');
        $this->assertSame('test', $this->project->service('database')->client_access);
    }

    public function test_custom_rules_per_collection_with_public_reads_and_validation(): void
    {
        $this->publish('database', [
            'posts' => [
                'read' => 'true',
                'create' => "auth != null && request.data.title is string && request.data.title != ''",
                'update' => 'auth != null && resource.owner == auth.uid',
                'delete' => 'false',
            ],
        ])->assertSessionHasNoErrors()->assertSessionHas('success');

        [$ada, $adaToken] = $this->token('ada@example.com');
        [, $bobToken] = $this->token('bob@example.com');

        // Visitors (no session) can read, but not write.
        $this->app()->postJson('/api/v1/db/posts/documents', ['data' => ['title' => 'x']])->assertForbidden()->assertJsonPath('code', 'rules_denied');
        $this->app($adaToken)->postJson('/api/v1/db/posts/documents', ['data' => ['title' => 3]])->assertForbidden();
        $id = $this->app($adaToken)->postJson('/api/v1/db/posts/documents', ['data' => ['title' => 'Bonjour']])
            ->assertCreated()->assertJsonPath('data.owner', $ada->uuid)->json('data.id');

        $this->app()->getJson('/api/v1/db/posts/documents')->assertOk()->assertJsonCount(1, 'data');
        $this->app()->getJson("/api/v1/db/posts/documents/{$id}")->assertOk()->assertJsonPath('data.data.title', 'Bonjour');

        $this->app($bobToken)->patchJson("/api/v1/db/posts/documents/{$id}", ['data' => ['title' => 'Piraté']])->assertForbidden();
        $this->app($adaToken)->patchJson("/api/v1/db/posts/documents/{$id}", ['data' => ['title' => 'Modifié']])->assertOk();
        $this->app($adaToken)->deleteJson("/api/v1/db/posts/documents/{$id}")->assertForbidden();

        // A collection without rules (and no "*") is closed.
        $this->app($adaToken)->postJson('/api/v1/db/secrets/documents', ['data' => ['a' => 1]])->assertForbidden();
        $this->app($adaToken)->getJson('/api/v1/db/secrets/documents')->assertForbidden();

        // An invalid session is still an error, even when visitors are allowed.
        $this->app('nope')->getJson('/api/v1/db/posts/documents')->assertUnauthorized();
    }

    public function test_lists_only_return_what_the_read_rule_allows(): void
    {
        $this->publish('database', ['*' => [
            'read' => 'resource.data.public == true || (auth != null && resource.owner == auth.uid)',
            'write' => 'auth != null',
        ]]);
        [, $adaToken] = $this->token('ada@example.com');
        [, $bobToken] = $this->token('bob@example.com');

        $this->app($adaToken)->postJson('/api/v1/db/notes/documents', ['data' => ['public' => true]])->assertCreated();
        $private = $this->app($adaToken)->postJson('/api/v1/db/notes/documents', ['data' => ['public' => false]])->json('data.id');

        $this->app($adaToken)->getJson('/api/v1/db/notes/documents')->assertJsonCount(2, 'data');
        $this->app($bobToken)->getJson('/api/v1/db/notes/documents')->assertJsonCount(1, 'data');
        $this->app()->getJson('/api/v1/db/notes/documents')->assertJsonCount(1, 'data');
        $this->app($bobToken)->getJson("/api/v1/db/notes/documents/{$private}")->assertForbidden();
    }

    public function test_storage_rules_see_the_upload(): void
    {
        $this->publish('storage', [
            'read' => 'true',
            'create' => "auth != null && request.size < 50000 && request.type in ['image/png', 'image/jpeg']",
            'delete' => 'resource.owner == auth.uid',
        ])->assertSessionHasNoErrors();
        [, $adaToken] = $this->token('ada@example.com');
        [, $bobToken] = $this->token('bob@example.com');

        $this->app($adaToken)->post('/api/v1/files', ['file' => UploadedFile::fake()->create('cv.pdf', 10, 'application/pdf')], ['Accept' => 'application/json'])->assertForbidden();
        $this->app($adaToken)->post('/api/v1/files', ['file' => UploadedFile::fake()->image('big.png')->size(100)], ['Accept' => 'application/json'])->assertForbidden();
        $id = $this->app($adaToken)->post('/api/v1/files', ['file' => UploadedFile::fake()->image('ok.png')], ['Accept' => 'application/json'])->assertCreated()->json('data.id');

        $this->app()->getJson('/api/v1/files')->assertOk()->assertJsonCount(1, 'data')->assertJsonMissingPath('data.0.author');
        $this->app($bobToken)->deleteJson("/api/v1/files/{$id}")->assertForbidden();
        $this->app($adaToken)->deleteJson("/api/v1/files/{$id}")->assertNoContent();
    }

    public function test_the_console_offers_the_rules_and_templates(): void
    {
        $this->get('/dashboard/databases')->assertInertia(fn ($page) => $page
            ->where('access.client_access', 'test')
            ->has('access.templates.owner')
            ->where('access.rules', fn (string $rules) => json_decode($rules, true)['*']['read'] === 'auth != null'));
    }
}
