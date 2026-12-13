<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/**
 * One call made with a server key.
 *
 * @property int $id
 * @property int $project_api_key_id
 * @property string $method
 * @property string $path
 * @property int $status
 * @property string|null $ip
 * @property Carbon|null $created_at
 */
class ProjectApiKeyLog extends Model
{
    public const KEEP = 200;

    public const UPDATED_AT = null;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }

    public static function record(ProjectApiKey $key, Request $request, int $status): void
    {
        $log = self::query()->create([
            'project_api_key_id' => $key->id,
            'method' => $request->getMethod(),
            'path' => mb_substr('/'.$request->path(), 0, 255),
            'status' => $status,
            'ip' => $request->ip(),
        ]);

        // Keep the last KEEP calls per key; pruned now and then.
        if ($log->id % 50 === 0) {
            $from = self::query()->where('project_api_key_id', $key->id)->orderByDesc('id')->skip(self::KEEP)->value('id');
            if ($from !== null) {
                self::query()->where('project_api_key_id', $key->id)->where('id', '<=', $from)->delete();
            }
        }
    }
}
