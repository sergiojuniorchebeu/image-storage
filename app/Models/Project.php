<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;

/**
 * @property int $id
 * @property string $uuid
 * @property int $user_id
 * @property string $name
 * @property string $plan
 * @property int $storage_quota_bytes
 * @property string $timezone scheduled functions read their cron in it
 * @property bool $is_active
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read User $user
 */
#[Fillable(['name', 'slug', 'allowed_origins', 'timezone'])]
class Project extends Model
{
    protected static function booted(): void
    {
        static::creating(function (Project $project): void {
            $project->uuid ??= (string) Str::uuid();
            if ($project->slug === null) {
                $base = Str::slug($project->name) ?: 'project';
                $slug = $base;
                $suffix = 2;

                while (static::query()->where('slug', $slug)->exists()) {
                    $slug = $base.'-'.$suffix++;
                }

                $project->slug = $slug;
            }
        });

        static::created(function (Project $project): void {
            foreach (array_keys(config('baas.services')) as $service) {
                $project->services()->create(['service' => $service]);
            }

            // Like Firebase: a new project comes with its keys, ready for the .env.
            $project->issueApiKey('public', 'Clé publique');
            $project->issueApiKey('secret', 'Clé secrète');
        });
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return HasMany<File, $this>
     */
    public function files(): HasMany
    {
        return $this->hasMany(File::class);
    }

    /**
     * @return HasMany<ProjectApiKey, $this>
     */
    public function apiKeys(): HasMany
    {
        return $this->hasMany(ProjectApiKey::class);
    }

    /**
     * @return HasMany<ProjectDatabase, $this>
     */
    public function databases(): HasMany
    {
        return $this->hasMany(ProjectDatabase::class);
    }

    /** @return HasMany<ProjectService, $this> */
    public function services(): HasMany
    {
        return $this->hasMany(ProjectService::class);
    }

    /** @return HasMany<ProjectAuthUser, $this> */
    public function authUsers(): HasMany
    {
        return $this->hasMany(ProjectAuthUser::class);
    }

    /** Web origin check for browser calls: scheme://host[:port], case-insensitive. */
    public function allowsOrigin(string $origin): bool
    {
        $normalize = static function (string $value): ?string {
            $parts = parse_url(trim($value));
            if (! isset($parts['scheme'], $parts['host'])) {
                return null;
            }

            return strtolower($parts['scheme'].'://'.$parts['host']).(isset($parts['port']) ? ':'.$parts['port'] : '');
        };

        $wanted = $normalize($origin);
        // The Cloudbase console itself (APP_URL) may always call the API, e.g. its passkey test page.
        $allowed = array_map($normalize, [...($this->allowed_origins ?? []), ...config('cors.allowed_origins', []), (string) config('app.url')]);

        return $wanted !== null && in_array($wanted, $allowed, true);
    }

    /** @return HasMany<ProjectAuthPasskey, $this> */
    public function authPasskeys(): HasMany
    {
        return $this->hasMany(ProjectAuthPasskey::class);
    }

    /** @return HasMany<ProjectAuthIdentity, $this> */
    public function authIdentities(): HasMany
    {
        return $this->hasMany(ProjectAuthIdentity::class);
    }

    /** @return HasMany<ProjectAuthProvider, $this> */
    public function authProviders(): HasMany
    {
        return $this->hasMany(ProjectAuthProvider::class);
    }

    /**
     * The project's configuration for a sign-in method, falling back to the
     * defaults in config/baas.php when it has never been saved.
     */
    public function authProvider(string $provider): ProjectAuthProvider
    {
        $defaults = config("baas.auth_providers.{$provider}");
        abort_if($defaults === null, 404);

        return $this->authProviders()->firstOrNew(
            ['provider' => $provider],
            ['enabled' => (bool) $defaults['default_enabled'], 'settings' => []],
        );
    }

    public function isAuthProviderEnabled(string $provider): bool
    {
        return (bool) config("baas.auth_providers.{$provider}.available") && $this->authProvider($provider)->enabled;
    }

    public function isServiceEnabled(string $service): bool
    {
        return $this->services()->where('service', $service)->whereNotNull('enabled_at')->exists();
    }

    public function getRouteKeyName(): string
    {
        return 'uuid';
    }

    public function usedStorageBytes(): int
    {
        return (int) $this->files()->sum('size');
    }

    public function remainingStorageBytes(): int
    {
        return max(0, $this->storage_quota_bytes - $this->usedStorageBytes());
    }

    /**
     * Revokes the previous secret and returns the only copy of the new one.
     */
    public function issueApiKey(string $type = 'secret', string $name = 'Default API key'): string
    {
        $prefix = $type === 'public' ? 'pk_live_' : 'sk_live_';
        $plainTextKey = $prefix.Str::random(40);

        // Named server keys live on until revoked one by one.
        $this->apiKeys()
            ->where('type', $type)
            ->where('named', false)
            ->whereNull('revoked_at')
            ->update(['revoked_at' => now()]);

        $this->apiKeys()->create([
            'name' => $name,
            'type' => $type,
            'key_prefix' => Str::substr($plainTextKey, 0, 16),
            'key_hash' => hash('sha256', $plainTextKey),
            'encrypted_key' => Crypt::encryptString($plainTextKey),
        ]);

        return $plainTextKey;
    }

    /** The active key in clear, or null for keys issued before keys were retrievable. */
    /**
     * A named server key, with limited rights when $scopes is given. Its
     * value is shown once and never stored in clear.
     *
     * @param  list<string>|null  $scopes
     */
    public function createServerKey(string $name, ?array $scopes, ?Carbon $expiresAt): string
    {
        $plainTextKey = 'sk_live_'.Str::random(40);

        $this->apiKeys()->create([
            'name' => $name,
            'type' => 'secret',
            'named' => true,
            'scopes' => $scopes,
            'key_prefix' => Str::substr($plainTextKey, 0, 16),
            'key_hash' => hash('sha256', $plainTextKey),
            'expires_at' => $expiresAt,
        ]);

        return $plainTextKey;
    }

    public function plainApiKey(string $type): ?string
    {
        $key = $this->apiKeys()->where('type', $type)->where('named', false)->whereNull('revoked_at')->latest('id')->first();

        return $key?->encrypted_key !== null ? Crypt::decryptString($key->encrypted_key) : null;
    }

    /**
     * A service's row; created on demand for services added to the platform
     * after the project (unknown names still 404).
     */
    public function service(string $service): ProjectService
    {
        abort_unless(array_key_exists($service, config('baas.services')), 404);

        return $this->services()->firstOrCreate(['service' => $service]);
    }

    /**
     * @return array<string, string>
     */
    /**
     * Roles defined for the project's end users ("admin" until changed).
     *
     * @return list<string>
     */
    public function roles(): array
    {
        return array_values($this->auth_roles ?? ['admin']);
    }

    /** @return list<string> */
    public function defaultRoles(): array
    {
        return array_values(array_intersect($this->auth_default_roles ?? [], $this->roles()));
    }

    /** @return HasMany<ProjectSecret, $this> */
    public function secrets(): HasMany
    {
        return $this->hasMany(ProjectSecret::class);
    }

    /** @return HasMany<ProjectFunction, $this> */
    public function functions(): HasMany
    {
        return $this->hasMany(ProjectFunction::class);
    }

    /** @return HasMany<ProjectSeed, $this> */
    public function seeds(): HasMany
    {
        return $this->hasMany(ProjectSeed::class);
    }

    protected function casts(): array
    {
        return [
            'storage_quota_bytes' => 'integer',
            'is_active' => 'boolean',
            'allowed_origins' => 'array',
            'auth_redirect_urls' => 'array',
            'auth_roles' => 'array',
            'auth_default_roles' => 'array',
        ];
    }
}
