<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\ProjectDatabaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Tests\TestCase;

class DatabaseApiTest extends TestCase
{
    use RefreshDatabase;

    private string $databasePath;

    protected function setUp(): void
    {
        parent::setUp();

        $this->databasePath = sys_get_temp_dir().'/image-storage-baas-'.Str::uuid();
        config()->set('baas.database_path', $this->databasePath);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->databasePath);

        parent::tearDown();
    }

    public function test_a_project_can_create_a_database_collection_and_record(): void
    {
        $user = User::factory()->create();
        $project = $user->projects()->create(['name' => 'Test', 'plan' => 'free', 'storage_quota_bytes' => 5 * 1024 * 1024]);
        $project->services()->where('service', 'database')->update(['enabled_at' => now()]);
        $key = $project->issueApiKey();

        $database = $this->withToken($key)
            ->postJson('/api/v1/databases', ['name' => 'Production', 'engine' => 'collections'])
            ->assertCreated()
            ->json('data');

        $collection = $this->withToken($key)
            ->postJson("/api/v1/databases/{$database['uuid']}/collections", ['name' => 'Tasks'])
            ->assertCreated()
            ->json('data');

        $this->withToken($key)
            ->postJson("/api/v1/databases/{$database['uuid']}/collections/{$collection['id']}/records", [
                'data' => ['title' => 'Construire le BaaS', 'done' => false],
            ])
            ->assertCreated()
            ->assertJsonPath('data.data.title', 'Construire le BaaS');

        $this->withToken($key)
            ->getJson("/api/v1/databases/{$database['uuid']}/collections/{$collection['id']}/records")
            ->assertOk()
            ->assertJsonPath('data.0.data.done', false);
    }

    public function test_a_free_project_cannot_create_more_than_one_database(): void
    {
        $user = User::factory()->create();
        $project = $user->projects()->create(['name' => 'Test', 'plan' => 'free', 'storage_quota_bytes' => 5 * 1024 * 1024]);
        $project->services()->where('service', 'database')->update(['enabled_at' => now()]);
        $key = $project->issueApiKey();

        $this->withToken($key)->postJson('/api/v1/databases', ['name' => 'One', 'engine' => 'collections'])->assertCreated();
        $this->withToken($key)->postJson('/api/v1/databases', ['name' => 'Two', 'engine' => 'collections'])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'La limite de bases de votre offre est atteinte.');
    }

    public function test_a_sqlite_database_exposes_tables_queries_and_json_seeds(): void
    {
        $user = User::factory()->create();
        $project = $user->projects()->create(['name' => 'Test', 'plan' => 'free', 'storage_quota_bytes' => 5 * 1024 * 1024]);
        $service = app(ProjectDatabaseService::class);
        $database = $service->create($project, 'Relational', 'sqlite');
        $this->assertSame(1024 * 1024, $database->quota_bytes);

        $service->executeSql($database, 'CREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0)');
        $this->assertSame('tasks', $service->tables($database)[0]['name']);

        $this->assertSame(1, $service->seed($database, [[
            'table' => 'tasks',
            'rows' => [['title' => 'Configurer Cloudbase', 'done' => 0]],
        ]]));

        $result = $service->executeSql($database, 'SELECT title, done FROM tasks');
        $this->assertSame('Configurer Cloudbase', $result['rows'][0]['title']);
    }
}
