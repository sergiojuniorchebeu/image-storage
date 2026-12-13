<?php

namespace Tests\Feature;

use App\Models\ProjectApiKey;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ProjectApiKeyTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_project_api_key_uploads_files_only_to_its_project(): void
    {
        Storage::fake('public');
        config()->set('uploads.disk', 'public');

        $user = User::factory()->create();
        $project = $user->projects()->create(['name' => 'Test', 'plan' => 'free', 'storage_quota_bytes' => 5 * 1024 * 1024]);
        $project->services()->where('service', 'storage')->update(['enabled_at' => now()]);
        $key = $project->issueApiKey();

        $response = $this->withToken($key)->post('/api/v1/files', [
            'file' => UploadedFile::fake()->create('guide.pdf', 12, 'application/pdf'),
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.user_id', $user->id);

        $this->assertDatabaseHas('project_api_keys', [
            'project_id' => $project->id,
            'revoked_at' => null,
        ]);
        $this->assertDatabaseHas('files', [
            'project_id' => $project->id,
            'user_id' => $user->id,
            'original_name' => 'guide.pdf',
        ]);
    }

    public function test_revoked_project_keys_are_rejected(): void
    {
        $user = User::factory()->create();
        $project = $user->projects()->create(['name' => 'Test', 'plan' => 'free', 'storage_quota_bytes' => 5 * 1024 * 1024]);
        $key = $project->issueApiKey();

        ProjectApiKey::query()->where('key_hash', hash('sha256', $key))->firstOrFail()->forceFill(['revoked_at' => now()])->save();

        $this->withToken($key)
            ->getJson('/api/v1/files')
            ->assertUnauthorized();
    }
}
