<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use App\Services\ProjectDatabaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use PDO;
use Tests\TestCase;

/** Roles and seeds on a SQL (SQLite) base: tables, columns, hand-made tables. */
class SqlSeedsTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private PDO $pdo;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        config(['baas.database_path' => storage_path('framework/testing/baas-'.uniqid())]);

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'Boutique']);
        $this->project = $owner->projects()->firstOrFail();
        foreach (['auth', 'database'] as $service) {
            $this->patch("/dashboard/services/{$service}", ['enabled' => true]);
        }
        $this->post('/dashboard/databases', ['name' => 'Production', 'engine' => 'sqlite'])->assertSessionHasNoErrors();
        $this->pdo = app(ProjectDatabaseService::class)->connection($this->project->databases()->firstOrFail());
    }

    protected function tearDown(): void
    {
        File::deleteDirectory((string) config('baas.database_path'));
        parent::tearDown();
    }

    private function runSeed(array $content): TestResponse
    {
        $this->post('/dashboard/seeds', ['name' => 'demo', 'content' => json_encode($content)]);

        return $this->post('/dashboard/seeds/'.$this->project->seeds()->firstOrFail()->id.'/run');
    }

    public function test_seeding_a_sql_base_creates_real_tables_and_typed_columns(): void
    {
        $this->runSeed([
            'users' => [['ref' => 'ada', 'email' => 'ada@example.com', 'password' => 'motdepasse']],
            'collections' => ['produits' => [
                ['owner' => '@ada', 'data' => ['nom' => 'Clavier', 'prix' => 49.9, 'stock' => 3, 'actif' => true, 'tags' => ['tech'], 'vendeur' => '@ada']],
                ['nom' => 'Souris', 'prix' => 19.5, 'stock' => 0, 'actif' => false],
            ]],
        ])->assertSessionHasNoErrors();

        $ada = $this->project->authUsers()->firstOrFail();
        $columns = array_column($this->pdo->query('PRAGMA table_info(produits)')->fetchAll(PDO::FETCH_ASSOC), 'type', 'name');
        $this->assertSame(['id' => 'TEXT', 'owner' => 'TEXT', 'created_at' => 'TEXT', 'updated_at' => 'TEXT', 'nom' => 'TEXT', 'prix' => 'REAL', 'stock' => 'INTEGER', 'actif' => 'INTEGER', 'tags' => 'TEXT', 'vendeur' => 'TEXT'], $columns);

        $row = $this->pdo->query("SELECT * FROM produits WHERE nom = 'Clavier'")->fetch(PDO::FETCH_ASSOC);
        $this->assertSame($ada->uuid, $row['owner']);
        $this->assertSame($ada->uuid, $row['vendeur'], '"@ada" in data becomes the uuid.');
        $this->assertSame('["tech"]', $row['tags']);
        $this->assertSame(1, (int) $row['actif']);

        // Plain SQL works on seeded rows (console SQL editor).
        $this->assertSame(1, (int) $this->pdo->query('SELECT COUNT(*) FROM produits WHERE stock > 0')->fetchColumn());
    }

    public function test_sql_specific_mistakes_are_refused_before_anything_is_written(): void
    {
        $this->post('/dashboard/seeds', ['name' => 'demo', 'content' => json_encode([
            'users' => [['ref' => 'ada', 'email' => 'ada@example.com']],
            'collections' => ['produits' => [
                ['nom' => 'ok'],
                ['id' => 12, 'prix' => 1],
                ['owner' => '@ada', 'data' => ['created_at' => 'hier']],
                ['nom complet' => 'x'],
                ['1er' => 'x'],
            ]],
        ])])->assertSessionHasErrors('content');

        $message = session('errors')->first('content');
        foreach (['« id » est réservé', '« created_at » est réservé', '« nom complet »', '« 1er »'] as $needle) {
            $this->assertStringContainsString($needle, $message);
        }
        // Validation happens before the run: nothing at all was created.
        $this->assertSame(0, $this->project->authUsers()->count());
        $this->assertFalse($this->pdo->query("SELECT 1 FROM sqlite_master WHERE name = 'produits'")->fetchColumn());
        $this->assertSame(0, $this->project->seeds()->count());
    }

    public function test_a_run_that_fails_halfway_leaves_nothing_behind(): void
    {
        // A hand-made table whose NOT NULL column the seed does not fill:
        // only the database can tell, in the middle of the run.
        $this->pdo->exec('CREATE TABLE commandes (id INTEGER PRIMARY KEY AUTOINCREMENT, total REAL NOT NULL)');
        $this->post('/dashboard/seeds', ['name' => 'demo', 'content' => json_encode([
            'roles' => ['vip'],
            'users' => [['ref' => 'ada', 'email' => 'ada@example.com', 'roles' => ['vip']]],
            'collections' => ['commandes' => [['owner' => '@ada', 'data' => ['total' => 10]], ['owner' => '@ada', 'data' => ['note' => 'sans total']]]],
        ])])->assertSessionHasNoErrors();

        $this->post('/dashboard/seeds/'.$this->project->seeds()->firstOrFail()->id.'/run')->assertSessionHasErrors('content');

        $this->assertStringContainsString('collections.commandes[1]', session('errors')->first('content'));
        $this->assertSame(0, $this->project->authUsers()->count(), 'Users created by the failed run are rolled back.');
        $this->assertSame(0, (int) $this->pdo->query('SELECT COUNT(*) FROM commandes')->fetchColumn(), 'Rows written before the failure are removed.');
        $this->assertNotContains('vip', $this->project->refresh()->roles());
    }

    public function test_hand_made_tables_reset_and_export(): void
    {
        $this->pdo->exec('CREATE TABLE commandes (id INTEGER PRIMARY KEY AUTOINCREMENT, total REAL NOT NULL)');
        $this->pdo->exec('INSERT INTO commandes (total) VALUES (100)'); // a real row, not from the seed

        $this->runSeed([
            'users' => [['ref' => 'ada', 'email' => 'ada@example.com', 'roles' => ['admin']]],
            'collections' => ['commandes' => [['owner' => '@ada', 'data' => ['total' => 25.5]], ['total' => 10]]],
        ])->assertSessionHasNoErrors();
        $this->assertSame(3, (int) $this->pdo->query('SELECT COUNT(*) FROM commandes')->fetchColumn());

        // Export reads SQL tables, owners as "@ref".
        $export = $this->getJson('/dashboard/seeds/export')->assertOk()->json();
        $this->assertCount(3, $export['collections']['commandes']);
        $this->assertContains('@ada', array_column($export['collections']['commandes'], 'owner'));

        // Re-running replaces only the seed's rows; reset leaves the real one.
        $seed = $this->project->seeds()->firstOrFail();
        $this->post("/dashboard/seeds/{$seed->id}/run")->assertSessionHasNoErrors();
        $this->assertSame(3, (int) $this->pdo->query('SELECT COUNT(*) FROM commandes')->fetchColumn());
        $this->post("/dashboard/seeds/{$seed->id}/reset");
        $this->assertSame([100.0], array_map('floatval', $this->pdo->query('SELECT total FROM commandes')->fetchAll(PDO::FETCH_COLUMN)));
        $this->assertSame(0, $this->project->authUsers()->count());
    }

    public function test_roles_protect_sql_tables_through_rules(): void
    {
        $this->patch('/dashboard/services/database/access', ['mode' => 'custom', 'rules' => json_encode([
            'produits' => ['read' => 'true', 'write' => "auth != null && 'admin' in auth.roles"],
        ])])->assertSessionHasNoErrors();
        $this->runSeed([
            'roles' => ['admin'],
            'users' => [
                ['email' => 'ada@example.com', 'password' => 'motdepasse', 'roles' => ['admin']],
                ['email' => 'bob@example.com', 'password' => 'motdepasse'],
            ],
        ])->assertSessionHasNoErrors();
        $this->project->authProvider('email_password')->forceFill(['settings' => ['require_email_verification' => false, 'password_min_length' => 8]])->save();
        $key = $this->project->plainApiKey('public');

        $login = fn (string $email) => $this->withHeaders(['X-Project-Key' => $key])->postJson('/api/v1/auth/login', ['email' => $email, 'password' => 'motdepasse'])->json('data.access_token');
        $ada = $login('ada@example.com');
        $bob = $login('bob@example.com');

        $this->withHeaders(['X-Project-Key' => $key, 'Authorization' => "Bearer {$bob}"])
            ->postJson('/api/v1/db/produits/documents', ['data' => ['nom' => 'x']])->assertForbidden();
        $this->withHeaders(['X-Project-Key' => $key, 'Authorization' => "Bearer {$ada}"])
            ->postJson('/api/v1/db/produits/documents', ['data' => ['nom' => 'Écran']])->assertCreated();
        $this->assertSame('Écran', $this->pdo->query('SELECT nom FROM produits')->fetchColumn());
    }
}
