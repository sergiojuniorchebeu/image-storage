<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AuthDashboardUsersTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    protected function setUp(): void
    {
        parent::setUp();

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'App']);
        $this->project = $owner->projects()->firstOrFail();
    }

    public function test_the_owner_can_create_a_user_who_can_then_sign_in(): void
    {
        $this->post('/dashboard/auth/users', [
            'email' => '  Ada@Example.com ',
            'name' => 'Ada',
            'password' => 'secret-pass',
            'email_verified' => true,
        ])->assertSessionHas('success');

        $user = $this->project->authUsers()->where('email', 'ada@example.com')->firstOrFail();
        $this->assertSame('Ada', $user->name);
        $this->assertNotNull($user->email_verified_at);
        $this->assertTrue(Hash::check('secret-pass', $user->password));

        $this->project->services()->where('service', 'auth')->update(['enabled_at' => now()]);
        $key = $this->project->issueApiKey('public', 'k');
        $this->withHeaders(['X-Project-Key' => $key])
            ->postJson('/api/v1/auth/login', ['email' => 'ada@example.com', 'password' => 'secret-pass'])
            ->assertOk();
    }

    public function test_password_is_optional_and_verification_can_be_left_pending(): void
    {
        $this->post('/dashboard/auth/users', ['email' => 'otp@example.com', 'email_verified' => false])->assertSessionHas('success');

        $user = $this->project->authUsers()->where('email', 'otp@example.com')->firstOrFail();
        $this->assertNull($user->password);
        $this->assertNull($user->email_verified_at);
    }

    public function test_duplicates_and_weak_passwords_are_refused(): void
    {
        $this->project->authUsers()->create(['email' => 'ada@example.com']);

        $this->post('/dashboard/auth/users', ['email' => 'ADA@example.com'])->assertSessionHasErrors('email');
        $this->post('/dashboard/auth/users', ['email' => 'bob@example.com', 'password' => 'short'])->assertSessionHasErrors('password');
        $this->assertSame(1, $this->project->authUsers()->count());
    }
}
