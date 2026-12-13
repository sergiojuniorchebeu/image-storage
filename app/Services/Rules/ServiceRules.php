<?php

namespace App\Services\Rules;

/**
 * The rules of one service, as written in the console:
 *
 *   database: { "notes": { "read": "…", "write": "…" }, "*": { … } }
 *   storage:  { "read": "…", "create": "…", "delete": "…" }
 *
 * "write" covers create, update and delete unless they are given on their
 * own. Whatever is not covered by a rule is refused.
 */
final class ServiceRules
{
    public const OPERATIONS = [
        'database' => ['read', 'write', 'create', 'update', 'delete'],
        'storage' => ['read', 'write', 'create', 'delete'],
    ];

    /** @var array<string, RuleExpression> */
    private array $compiled = [];

    /** @param array<string, mixed> $rules */
    private function __construct(public readonly string $service, private readonly array $rules) {}

    /** @param array<string, mixed> $rules */
    public static function make(string $service, array $rules): self
    {
        return new self($service, $rules);
    }

    /**
     * Ready-made rule sets, also offered as templates in the console.
     *
     * @return array<string, mixed>
     */
    public static function preset(string $service, string $name): array
    {
        $own = 'auth != null && resource.owner == auth.uid';

        $set = match ($name) {
            'test' => ['read' => 'auth != null', 'write' => 'auth != null'],
            'owner' => ['read' => $own, 'create' => 'auth != null', 'update' => $own, 'delete' => $own],
            'public_read' => ['read' => 'true', 'create' => 'auth != null', 'update' => $own, 'delete' => $own],
            'admin_write' => ['read' => 'auth != null', 'write' => "auth != null && 'admin' in auth.roles"],
            default => ['read' => 'false', 'write' => 'false'],
        };

        if ($service === 'storage') {
            unset($set['update']);

            return $set;
        }

        return ['*' => $set];
    }

    /**
     * Checks a rule set written by hand; returns readable errors, empty when valid.
     *
     * @return list<string>
     */
    public static function validate(string $service, mixed $rules): array
    {
        if (! is_array($rules) || ($rules !== [] && array_is_list($rules))) {
            return ['Les règles doivent être un objet JSON.'];
        }

        $errors = [];
        $groups = $service === 'database' ? $rules : ['' => $rules];

        foreach ($groups as $collection => $set) {
            $prefix = $collection === '' ? '' : $collection.'.';

            if ($service === 'database' && $collection !== '*' && ! preg_match('/^[a-z0-9][a-z0-9_-]{0,62}$/i', (string) $collection)) {
                $errors[] = "« {$collection} » n’est pas un nom de collection valide (ou « * » pour toutes).";

                continue;
            }
            if (! is_array($set) || ($set !== [] && array_is_list($set))) {
                $errors[] = ($prefix === '' ? 'Les règles' : "« {$collection} »").' doit être un objet { "read": …, "write": … }.';

                continue;
            }

            foreach ($set as $operation => $expression) {
                if (! in_array($operation, self::OPERATIONS[$service], true)) {
                    $errors[] = "{$prefix}{$operation} : opération inconnue (".implode(', ', self::OPERATIONS[$service]).').';

                    continue;
                }
                if (! is_string($expression) && ! is_bool($expression)) {
                    $errors[] = "{$prefix}{$operation} : la règle doit être un texte, par exemple \"auth != null\".";

                    continue;
                }

                try {
                    RuleExpression::parse($expression);
                } catch (RuleSyntaxException $exception) {
                    $errors[] = "{$prefix}{$operation} : {$exception->getMessage()}.";
                }
            }
        }

        return $errors;
    }

    /** The expression guarding an operation, or null when nothing allows it. */
    public function expression(string $operation, ?string $collection = null): ?RuleExpression
    {
        $set = $this->service === 'database'
            ? ($this->rules[$collection ?? '*'] ?? $this->rules['*'] ?? [])
            : $this->rules;

        $source = $set[$operation] ?? ($operation === 'read' ? null : ($set['write'] ?? null));
        if ($source === null) {
            return null;
        }

        $key = ($collection ?? '').':'.$operation;

        return $this->compiled[$key] ??= RuleExpression::parse($source);
    }
}
