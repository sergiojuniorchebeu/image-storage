<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class WellKnownTest extends TestCase
{
    use RefreshDatabase;

    public function test_association_files_are_served_for_the_matching_domain_only(): void
    {
        $project = User::factory()->create()->projects()->create(['name' => 'App', 'plan' => 'free', 'storage_quota_bytes' => 1024]);
        $project->authProvider('passkey')->fill([
            'enabled' => true,
            'settings' => [
                'rp_id' => 'abc123.ngrok-free.app',
                'ios_app_ids' => ['ABCDE12345.com.monapp.ios'],
                'android_package' => 'com.monapp',
                'android_sha256' => ['FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C'],
            ],
        ])->save();

        $this->get('https://abc123.ngrok-free.app/.well-known/apple-app-site-association')
            ->assertOk()
            ->assertExactJson(['webcredentials' => ['apps' => ['ABCDE12345.com.monapp.ios']]]);

        $this->get('https://abc123.ngrok-free.app/.well-known/assetlinks.json')
            ->assertOk()
            ->assertJsonPath('0.target.package_name', 'com.monapp');

        $this->get('https://other.example.com/.well-known/assetlinks.json')->assertNotFound();
    }
}
