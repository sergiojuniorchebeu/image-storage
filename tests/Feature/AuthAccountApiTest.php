<?php

namespace Tests\Feature;

use App\Mail\AuthMail;
use App\Models\AuthOtpCode;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Models\User;
use App\Services\ProjectDatabaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** An end user managing their own account, and the console managing users. */
class AuthAccountApiTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $key;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        Storage::fake('public');
        config(['uploads.disk' => 'public', 'baas.database_path' => storage_path('framework/testing/baas-'.uniqid())]);

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'Blog']);
        $this->project = $owner->projects()->firstOrFail();
        foreach (['auth', 'storage', 'database'] as $service) {
            $this->patch("/dashboard/services/{$service}", ['enabled' => true]);
        }
        $this->key = $this->project->plainApiKey('public');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory((string) config('baas.database_path'));
        parent::tearDown();
    }

    /** @return array{0: ProjectAuthUser, 1: string} */
    private function user(string $email, ?string $password = 'secret-pass'): array
    {
        $user = $this->project->authUsers()->create(['email' => $email, 'password' => $password]);
        $user->forceFill(['email_verified_at' => now()])->save();

        return [$user, $user->createToken('auth-session:email_password', ['*'], now()->addDay())->plainTextToken];
    }

    private function as(?string $token): static
    {
        $this->flushHeaders();

        return $this->withHeaders(['X-Project-Key' => $this->key, ...($token ? ['Authorization' => "Bearer {$token}"] : [])]);
    }

    public function test_profile_update(): void
    {
        [, $token] = $this->user('ada@example.com');

        $this->as($token)->patchJson('/api/v1/auth/me', ['name' => '  Ada Lovelace '])->assertOk()->assertJsonPath('data.user.name', 'Ada Lovelace');
        $this->as($token)->getJson('/api/v1/auth/me')->assertJsonPath('data.user.name', 'Ada Lovelace')->assertJsonPath('data.user.has_password', true);
        $this->as(null)->patchJson('/api/v1/auth/me', ['name' => 'X'])->assertUnauthorized();
    }

    public function test_change_password_closes_other_sessions(): void
    {
        [$ada, $token] = $this->user('ada@example.com');
        $other = $ada->createToken('auth-session:email_password')->plainTextToken;

        $this->as($token)->postJson('/api/v1/auth/password/change', ['current_password' => 'wrong', 'password' => 'nouveau-pass'])
            ->assertStatus(422)->assertJsonPath('code', 'invalid_credentials');
        $this->as($token)->postJson('/api/v1/auth/password/change', ['current_password' => 'secret-pass', 'password' => 'court'])
            ->assertStatus(422)->assertJsonPath('code', 'weak_password');
        $this->as($token)->postJson('/api/v1/auth/password/change', ['current_password' => 'secret-pass', 'password' => 'nouveau-pass'])->assertOk();

        $this->assertTrue(Hash::check('nouveau-pass', $ada->refresh()->password));
        $this->as($token)->getJson('/api/v1/auth/me')->assertOk();
        $this->as($other)->getJson('/api/v1/auth/me')->assertUnauthorized();
        Mail::assertSent(AuthMail::class, fn (AuthMail $mail) => $mail->hasTo('ada@example.com') && $mail->heading === 'Mot de passe modifié');
    }

    public function test_passwordless_users_can_add_a_password(): void
    {
        [$ada, $token] = $this->user('ada@example.com', null);

        $this->as($token)->postJson('/api/v1/auth/password/change', ['password' => 'nouveau-pass'])->assertOk()->assertJsonPath('data.user.has_password', true);
        $this->as(null)->postJson('/api/v1/auth/login', ['email' => 'ada@example.com', 'password' => 'nouveau-pass'])->assertOk();
    }

    public function test_change_email_with_a_code_sent_to_the_new_address(): void
    {
        [$ada, $token] = $this->user('ada@example.com');
        $this->user('bob@example.com');

        $this->as($token)->postJson('/api/v1/auth/email/change', ['email' => 'BOB@example.com'])->assertStatus(422)->assertJsonPath('code', 'email_taken');
        $this->as($token)->postJson('/api/v1/auth/email/change', ['email' => 'ada@nouveau.fr'])->assertStatus(202);
        Mail::assertSent(AuthMail::class, fn (AuthMail $mail) => $mail->hasTo('ada@nouveau.fr') && $mail->code !== null);

        $this->as($token)->postJson('/api/v1/auth/email/change/confirm', ['code' => '000000'])->assertStatus(422)->assertJsonPath('code', 'invalid_code');
        AuthOtpCode::query()->where('purpose', 'change_email')->latest('id')->firstOrFail()->forceFill(['code_hash' => Hash::make('123456'), 'attempts' => 0])->save();
        $this->as($token)->postJson('/api/v1/auth/email/change/confirm', ['code' => '123456'])
            ->assertOk()->assertJsonPath('data.user.email', 'ada@nouveau.fr')->assertJsonPath('data.user.pending_email', null);

        Mail::assertSent(AuthMail::class, fn (AuthMail $mail) => $mail->hasTo('ada@example.com') && $mail->heading === 'Adresse e-mail modifiée');
        $this->as(null)->postJson('/api/v1/auth/login', ['email' => 'ada@nouveau.fr', 'password' => 'secret-pass'])->assertOk();
    }

    public function test_deleting_the_account_removes_its_files_and_documents(): void
    {
        [$ada, $token] = $this->user('ada@example.com');
        [, $bobToken] = $this->user('bob@example.com');

        $this->as($token)->post('/api/v1/files', ['file' => UploadedFile::fake()->image('a.png')], ['Accept' => 'application/json'])->assertCreated();
        $this->as($token)->postJson('/api/v1/db/notes/documents', ['data' => ['text' => 'à moi']])->assertCreated();
        $this->as($bobToken)->postJson('/api/v1/db/notes/documents', ['data' => ['text' => 'à Bob']])->assertCreated();

        $this->as($token)->deleteJson('/api/v1/auth/me')->assertStatus(422)->assertJsonPath('code', 'invalid_credentials');
        $this->as($token)->deleteJson('/api/v1/auth/me', ['password' => 'secret-pass'])
            ->assertOk()->assertJsonPath('data.deleted', ['files' => 1, 'documents' => 1]);

        $this->assertModelMissing($ada);
        $this->assertSame(0, $this->project->files()->count());
        $this->as($token)->getJson('/api/v1/auth/me')->assertUnauthorized();
        $this->as($bobToken)->getJson('/api/v1/db/notes/documents')->assertJsonPath('meta.total', 1);
        Mail::assertSent(AuthMail::class, fn (AuthMail $mail) => $mail->hasTo('ada@example.com') && $mail->heading === 'Compte supprimé');
    }

    public function test_deleting_the_account_also_cleans_sql_tables(): void
    {
        $this->post('/dashboard/databases', ['name' => 'Production', 'engine' => 'sqlite']);
        [, $token] = $this->user('ada@example.com', null);
        $this->as($token)->postJson('/api/v1/db/articles/documents', ['data' => ['title' => 'Un']])->assertCreated();
        $this->as($token)->postJson('/api/v1/db/articles/documents', ['data' => ['title' => 'Deux']])->assertCreated();

        // Passwordless accounts are deleted with their session alone.
        $this->as($token)->deleteJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.deleted.documents', 2);

        $database = $this->project->databases()->firstOrFail();
        $this->assertSame(0, (int) app(ProjectDatabaseService::class)->connection($database)->query('SELECT COUNT(*) FROM articles')->fetchColumn());
    }

    public function test_the_console_disables_users_and_sends_resets(): void
    {
        [$ada, $token] = $this->user('ada@example.com');

        $this->post("/dashboard/auth/users/{$ada->uuid}/toggle")->assertSessionHas('success');
        $this->as($token)->getJson('/api/v1/auth/me')->assertUnauthorized();
        $this->as(null)->postJson('/api/v1/auth/login', ['email' => 'ada@example.com', 'password' => 'secret-pass'])
            ->assertForbidden()->assertJsonPath('code', 'account_disabled');
        $this->get('/dashboard/auth')->assertInertia(fn ($page) => $page->whereNot('users.0.disabled_at', null));

        $this->post("/dashboard/auth/users/{$ada->uuid}/toggle");
        $this->as(null)->postJson('/api/v1/auth/login', ['email' => 'ada@example.com', 'password' => 'secret-pass'])->assertOk();

        $this->post("/dashboard/auth/users/{$ada->uuid}/password-reset")->assertSessionHas('success');
        Mail::assertSent(AuthMail::class, fn (AuthMail $mail) => $mail->hasTo('ada@example.com') && $mail->heading === 'Réinitialisation du mot de passe');
    }

    public function test_the_email_is_html_signed_with_the_project_name(): void
    {
        $html = AuthMail::code($this->project, 'Votre code de connexion', ['Saisissez ce code.'], '482913', 10)->render();

        $this->assertStringContainsString('482913', $html);
        $this->assertStringContainsString('Blog', $html);
        $this->assertStringContainsString('expire dans 10 minutes', $html);
    }
}
