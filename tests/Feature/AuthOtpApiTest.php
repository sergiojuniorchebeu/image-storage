<?php

namespace Tests\Feature;

use App\Models\AuthOtpCode;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class AuthOtpApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_an_enabled_auth_service_can_issue_and_verify_an_email_otp(): void
    {
        Mail::fake();

        $owner = User::factory()->create();
        $project = $owner->projects()->create(['name' => 'Test', 'plan' => 'free', 'storage_quota_bytes' => 5 * 1024 * 1024]);
        $project->services()->where('service', 'auth')->update(['enabled_at' => now()]);
        $key = $project->issueApiKey('public', 'Default public key');

        $this->withToken($key)
            ->postJson('/api/v1/auth/otp/request', ['email' => 'client@example.com', 'name' => 'Client'])
            ->assertOk()
            ->assertJsonPath('message', 'Code envoyé par e-mail.');

        AuthOtpCode::query()->firstOrFail()->forceFill(['code_hash' => Hash::make('123456')])->save();

        $this->withToken($key)
            ->postJson('/api/v1/auth/otp/verify', ['email' => 'client@example.com', 'code' => '123456'])
            ->assertOk()
            ->assertJsonPath('data.user.email', 'client@example.com')
            ->assertJsonStructure(['data' => ['access_token']]);

        $this->assertDatabaseHas('project_auth_users', [
            'project_id' => $project->id,
            'email' => 'client@example.com',
        ]);
    }
}
