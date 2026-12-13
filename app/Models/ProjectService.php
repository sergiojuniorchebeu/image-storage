<?php

namespace App\Models;

use App\Services\ClientAccess;
use App\Services\Rules\ServiceRules;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $project_id
 * @property string $service
 * @property Carbon|null $enabled_at
 * @property string $client_access test | owner | locked | custom
 * @property Carbon|null $client_access_expires_at
 * @property array<string, mixed>|null $client_rules rules written in the console (custom mode)
 */
#[Fillable(['service', 'client_access', 'client_access_expires_at'])]
class ProjectService extends Model
{
    public $timestamps = false;

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /**
     * What the console's rules card needs: the mode, the rules text to edit
     * (the current preset's equivalent until custom rules are written) and
     * the templates it offers.
     *
     * @return array<string, mixed>
     */
    public function accessForConsole(): array
    {
        $json = fn (array $rules) => json_encode($rules, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $preset = in_array($this->client_access, [ClientAccess::TEST, ClientAccess::OWNER], true) ? $this->client_access : 'locked';

        return [
            'client_access' => $this->client_access,
            'client_access_expires_at' => $this->client_access_expires_at,
            'rules' => $json($this->client_rules ?? ServiceRules::preset($this->service, $preset)),
            'templates' => collect(['test', 'owner', 'public_read', 'admin_write', 'locked'])
                ->mapWithKeys(fn (string $name) => [$name => $json(ServiceRules::preset($this->service, $name))])
                ->all(),
        ];
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['enabled_at' => 'datetime', 'client_access_expires_at' => 'datetime', 'client_rules' => 'array'];
    }
}
