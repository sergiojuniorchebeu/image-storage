<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Models\ProjectDocumentChange;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** GET /db/{collection}/stream: Server-Sent Events filtered by the read rules. */
class RealtimeTest extends TestCase
{
    use RefreshDatabase;

    private Project $project;

    private string $publicKey;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'baas.database_path' => storage_path('framework/testing/databases-'.uniqid()),
            // One pass over the changes, then the connection ends.
            'baas.realtime.connection_seconds' => 0,
        ]);

        $owner = User::factory()->create();
        $this->actingAs($owner);
        $this->post('/dashboard/projects', ['name' => 'Chat']);
        $this->project = $owner->projects()->firstOrFail();
        $this->patch('/dashboard/services/database', ['enabled' => true]);
        $this->patch('/dashboard/services/auth', ['enabled' => true]);
        $this->publicKey = $this->project->plainApiKey('public');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory((string) config('baas.database_path'));
        parent::tearDown();
    }

    private function as(ProjectAuthUser $user): array
    {
        return ['X-Project-Key' => $this->publicKey, 'Authorization' => 'Bearer '.$user->createToken('auth-session:test', ['*'], now()->addDay())->plainTextToken];
    }

    /** @return list<array{id: string|null, event: string, data: mixed}> */
    private function events(TestResponse $response): array
    {
        $events = [];
        foreach (preg_split('/\n\n/', trim($response->streamedContent())) as $frame) {
            $event = ['id' => null, 'event' => 'message', 'data' => null];
            foreach (explode("\n", $frame) as $line) {
                [$field, $value] = array_pad(explode(': ', $line, 2), 2, '');
                match ($field) {
                    'id' => $event['id'] = $value,
                    'event' => $event['event'] = $value,
                    'data' => $event['data'] = json_decode($value, true),
                    default => null,
                };
            }
            if ($event['data'] !== null) {
                $events[] = $event;
            }
        }

        return $events;
    }

    public function test_each_user_receives_the_changes_their_rules_let_them_read(): void
    {
        $ada = $this->project->authUsers()->create(['email' => 'ada@example.com']);
        $bob = $this->project->authUsers()->create(['email' => 'bob@example.com']);

        // Owner mode: each one only sees their own documents.
        $this->project->service('database')->forceFill(['client_access' => 'owner'])->save();
        $this->flushHeaders();
        $cursor = $this->withHeaders($this->as($ada))->get('/api/v1/db/notes/stream');
        $start = $this->events($cursor)[0]['data']['cursor'];

        $this->flushHeaders();
        $id = $this->withHeaders($this->as($ada))->postJson('/api/v1/db/notes/documents', ['data' => ['texte' => 'un']])->json('data.id');
        $this->flushHeaders();
        $this->withHeaders($this->as($bob))->postJson('/api/v1/db/notes/documents', ['data' => ['texte' => 'à bob']])->assertCreated();
        $this->flushHeaders();
        $this->withHeaders($this->as($ada))->patchJson("/api/v1/db/notes/documents/{$id}", ['data' => ['texte' => 'deux']])->assertOk();
        $this->flushHeaders();
        $this->withHeaders($this->as($ada))->deleteJson("/api/v1/db/notes/documents/{$id}")->assertNoContent();

        $this->flushHeaders();
        $response = $this->withHeaders([...$this->as($ada), 'Last-Event-ID' => (string) $start])->get('/api/v1/db/notes/stream');
        $response->assertOk();
        $this->assertStringStartsWith('text/event-stream', $response->headers->get('Content-Type'));

        $changes = array_values(array_filter($this->events($response), fn ($e) => $e['event'] === 'change'));
        $this->assertSame(
            [['created', 'un'], ['updated', 'deux'], ['deleted', 'deux']],
            array_map(fn ($e) => [$e['data']['type'], $e['data']['document']['data']['texte']], $changes),
        );
        $this->assertSame($id, $changes[0]['data']['id']);

        // Bob only gets his own note; the cursor still moves past Ada's.
        $this->flushHeaders();
        $bobs = $this->withHeaders([...$this->as($bob), 'Last-Event-ID' => (string) $start])->get('/api/v1/db/notes/stream');
        $this->assertSame(['à bob'], array_map(fn ($e) => $e['data']['document']['data']['texte'], array_values(array_filter($this->events($bobs), fn ($e) => $e['event'] === 'change'))));
        $this->assertStringEndsWith('id: '.ProjectDocumentChange::query()->max('id'), trim($bobs->streamedContent()));

        // Another collection's stream stays quiet.
        $this->flushHeaders();
        $other = $this->withHeaders([...$this->as($ada), 'Last-Event-ID' => (string) $start])->get('/api/v1/db/autres/stream');
        $this->assertSame(['ready'], array_column($this->events($other), 'event'));
    }

    public function test_writes_from_functions_and_servers_are_streamed_and_visitors_need_a_rule(): void
    {
        $this->flushHeaders();
        $this->withHeaders(['X-Project-Key' => $this->publicKey])->get('/api/v1/db/notes/stream')->assertUnauthorized();

        $secret = $this->project->plainApiKey('secret');
        $this->flushHeaders();
        $this->withHeaders(['Authorization' => "Bearer {$secret}"])->postJson('/api/v1/db/notes/documents', ['data' => ['texte' => 'serveur']])->assertCreated();

        $this->flushHeaders();
        $response = $this->withHeaders(['Authorization' => "Bearer {$secret}"])->get('/api/v1/db/notes/stream?since=0');
        $this->assertSame(['ready', 'change'], array_column($this->events($response), 'event'));
    }
}
