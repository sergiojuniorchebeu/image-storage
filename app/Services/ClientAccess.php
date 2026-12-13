<?php

namespace App\Services;

use App\Exceptions\AuthFlowException;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Services\Rules\RuleExpression;
use App\Services\Rules\ServiceRules;
use Closure;
use Illuminate\Http\JsonResponse;

/**
 * Firebase-style security rules for Storage and Database calls.
 *
 *  - server: secret key, full access (back-ends, the console)
 *  - test:   any signed-in end user reads and writes everything, until expiry
 *  - owner:  each signed-in end user only sees and changes their own data
 *  - locked: apps are refused, only the secret key works
 *  - custom: rules written in the console (see Rules\RuleExpression)
 */
class ClientAccess
{
    public const TEST = 'test';

    public const OWNER = 'owner';

    public const LOCKED = 'locked';

    public const CUSTOM = 'custom';

    public const MODES = [self::TEST, self::OWNER, self::LOCKED, self::CUSTOM];

    public const TEST_DAYS = 30;

    public function __construct(
        public readonly string $mode,
        public readonly ?ProjectAuthUser $user = null,
        private readonly ?ServiceRules $rules = null,
    ) {}

    public static function server(): self
    {
        return new self('server');
    }

    /**
     * Rules for a call made with the project key. Only custom rules may let
     * visitors without a session in; the other modes need a signed-in user.
     *
     * @param  Closure(): ?ProjectAuthUser  $user  resolves the session, throws when it is invalid
     */
    public static function forApp(Project $project, string $service, Closure $user): self
    {
        $row = $project->service($service);

        return match ($row->client_access) {
            self::LOCKED => throw new AuthFlowException('Ce service n’accepte pas les appels depuis une application (serveur uniquement).', 'rules_denied', 403),
            self::CUSTOM => new self(self::CUSTOM, $user(), ServiceRules::make($service, $row->client_rules ?? [])),
            self::TEST => $row->client_access_expires_at !== null && $row->client_access_expires_at->isPast()
                ? throw new AuthFlowException('Le mode test de ce service a expiré. Choisissez des règles dans la console Cloudbase.', 'rules_expired', 403)
                : new self(self::TEST, $user() ?? throw self::signInRequired(), ServiceRules::make($service, ServiceRules::preset($service, self::TEST))),
            default => new self(self::OWNER, $user() ?? throw self::signInRequired(), ServiceRules::make($service, ServiceRules::preset($service, self::OWNER))),
        };
    }

    public function isServer(): bool
    {
        return $this->mode === 'server';
    }

    /**
     * @param  array<string, mixed>|null  $resource  the stored document or file
     * @param  array<string, mixed>  $request  what the call wants to write
     */
    public function allows(string $operation, ?string $collection = null, ?array $resource = null, array $request = []): bool
    {
        if ($this->isServer()) {
            return true;
        }

        return $this->rules?->expression($operation, $collection)?->allows($this->context($resource, $request)) === true;
    }

    /** Same as allows(), but answers the call with a 403 when refused. */
    public function authorize(string $operation, ?string $collection = null, ?array $resource = null, array $request = []): void
    {
        if (! $this->allows($operation, $collection, $resource, $request)) {
            abort(self::denied());
        }
    }

    /**
     * True when reads can only ever return the caller's own data: lists and
     * lookups are then limited to that owner up front, and anything else is
     * reported as not found rather than refused.
     */
    public function ownerOnly(?string $collection = null): bool
    {
        return ! $this->isServer() && $this->read($collection)?->requiresOwner() === true;
    }

    /**
     * Lists: refuses outright when no item could ever be read; otherwise
     * keeps only the items the read rule accepts.
     *
     * @template T
     *
     * @param  list<T>  $items
     * @param  Closure(T): array<string, mixed>  $resource
     * @return list<T>
     */
    public function readable(array $items, ?string $collection, Closure $resource): array
    {
        if ($this->isServer()) {
            return $items;
        }

        $rule = $this->read($collection);
        if ($rule === null || (! $rule->uses('resource') && ! $rule->allows($this->context(null, []))) || ($rule->requiresOwner() && $this->user === null)) {
            abort(self::denied());
        }

        return array_values(array_filter($items, fn ($item) => $rule->allows($this->context($resource($item), []))));
    }

    public static function denied(): JsonResponse
    {
        return response()->json(['message' => 'Refusé par les règles de sécurité du projet.', 'code' => 'rules_denied'], 403);
    }

    private function read(?string $collection): ?RuleExpression
    {
        return $this->rules?->expression('read', $collection);
    }

    private static function signInRequired(): AuthFlowException
    {
        return new AuthFlowException('Session invalide ou expirée.', 'invalid_session', 401);
    }

    /** @return array<string, mixed> */
    private function context(?array $resource, array $request): array
    {
        return [
            'auth' => $this->user === null ? null : [
                'uid' => $this->user->uuid,
                'email' => $this->user->email,
                'email_verified' => $this->user->email_verified_at !== null,
                'name' => $this->user->name,
                'roles' => $this->user->roleList(),
            ],
            'resource' => $resource,
            'request' => $request,
            'now' => time(),
        ];
    }
}
