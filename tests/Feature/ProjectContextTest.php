<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectContextTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_developer_can_create_and_select_a_project(): void
    {
        config()->set('baas.free_project_limit', 2);
        $user = User::factory()->create();
        $first = $user->projects()->create(['name' => 'Premier projet', 'plan' => 'free', 'storage_quota_bytes' => 5 * 1024 * 1024]);

        $response = $this->actingAs($user)->post('/dashboard/projects', [
            'name' => 'Application mobile',
        ]);

        $response->assertRedirect('/dashboard');
        $second = $user->projects()->where('name', 'Application mobile')->firstOrFail();
        $this->assertNotSame($first->id, $second->id);
        $this->assertSame($second->id, session('cloudbase.current_project_id'));

        $this->actingAs($user)
            ->patch("/dashboard/projects/{$first->uuid}/select")
            ->assertRedirect();

        $this->assertSame($first->id, session('cloudbase.current_project_id'));
    }

    public function test_a_developer_without_a_project_is_sent_to_the_projects_list(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->get('/dashboard')->assertRedirect('/projects');
        $this->actingAs($user)->get('/projects')->assertOk();
    }
}
