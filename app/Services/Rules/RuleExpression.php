<?php

namespace App\Services\Rules;

/**
 * A tiny, safe expression language for security rules, close to Firebase's:
 *
 *   auth != null && resource.owner == auth.uid
 *   request.data.title is string && request.size < 5000000
 *   'admin' in auth.roles || resource.data.public == true
 *
 * Variables: auth, resource, request, now. Operators: || && ! == != < <= > >=
 * in, is (string|number|bool|map|list|null). Nothing is ever eval()'d: the
 * text is parsed into a small tree, evaluated against plain PHP arrays.
 */
final class RuleExpression
{
    public const ROOTS = ['auth', 'resource', 'request', 'now'];

    private const TYPES = ['string', 'number', 'int', 'float', 'bool', 'map', 'list', 'null'];

    /** @var list<array{0: string, 1: mixed, 2: int}> */
    private array $tokens = [];

    private int $position = 0;

    /** @param array<string, mixed> $tree */
    private function __construct(public readonly string $source, private array $tree = []) {}

    /** @throws RuleSyntaxException */
    public static function parse(string|bool $source): self
    {
        $source = is_bool($source) ? ($source ? 'true' : 'false') : trim($source);
        $expression = new self($source);
        $expression->tokens = self::tokenize($source);
        $expression->tree = $expression->parseOr();

        if ($expression->peek()[0] !== 'end') {
            throw new RuleSyntaxException('symbole inattendu « '.$expression->peek()[1].' »');
        }

        return $expression;
    }

    /** Only `true` allows; anything else (false, null, 1, "yes") refuses. */
    public function allows(array $context): bool
    {
        return $this->evaluate($this->tree, $context) === true;
    }

    public function uses(string $root): bool
    {
        return $this->mentions($this->tree, $root);
    }

    /**
     * True when the rule can only pass for the caller's own data, i.e. one of
     * its top-level "&&" terms is `resource.owner == auth.uid`. The query can
     * then be limited to that owner before rows are loaded.
     */
    public function requiresOwner(): bool
    {
        foreach ($this->conjuncts($this->tree) as $term) {
            if ($term['type'] === 'binary' && $term['op'] === '==') {
                $sides = [$this->pathOf($term['left']), $this->pathOf($term['right'])];
                sort($sides);
                if ($sides === ['auth.uid', 'resource.owner']) {
                    return true;
                }
            }
        }

        return false;
    }

    // --- Tokenizer ---------------------------------------------------------

    /** @return list<array{0: string, 1: mixed, 2: int}> */
    private static function tokenize(string $source): array
    {
        $tokens = [];
        $length = strlen($source);
        $i = 0;

        while ($i < $length) {
            $char = $source[$i];

            if (ctype_space($char)) {
                $i++;

                continue;
            }

            $two = substr($source, $i, 2);
            if (in_array($two, ['==', '!=', '<=', '>=', '&&', '||'], true)) {
                $tokens[] = ['op', $two, $i];
                $i += 2;

                continue;
            }
            if (in_array($char, ['<', '>', '!', '(', ')', '[', ']', '.', ','], true)) {
                $tokens[] = ['op', $char, $i];
                $i++;

                continue;
            }
            if ($char === '=') {
                throw new RuleSyntaxException('utilisez « == » pour comparer (position '.($i + 1).')');
            }

            if ($char === '"' || $char === "'") {
                $value = '';
                $i++;
                while ($i < $length && $source[$i] !== $char) {
                    if ($source[$i] === '\\' && $i + 1 < $length) {
                        $i++;
                    }
                    $value .= $source[$i];
                    $i++;
                }
                if ($i >= $length) {
                    throw new RuleSyntaxException('texte non fermé (il manque '.$char.')');
                }
                $tokens[] = ['string', $value, $i];
                $i++;

                continue;
            }

            if (preg_match('/\G-?\d+(\.\d+)?/', $source, $match, 0, $i)) {
                $tokens[] = ['number', str_contains($match[0], '.') ? (float) $match[0] : (int) $match[0], $i];
                $i += strlen($match[0]);

                continue;
            }

            if (preg_match('/\G[A-Za-z_][A-Za-z0-9_]*/', $source, $match, 0, $i)) {
                $tokens[] = ['ident', $match[0], $i];
                $i += strlen($match[0]);

                continue;
            }

            throw new RuleSyntaxException('caractère inattendu « '.$char.' » (position '.($i + 1).')');
        }

        $tokens[] = ['end', 'fin de la règle', $length];

        return $tokens;
    }

    // --- Parser ------------------------------------------------------------

    /** @return array{0: string, 1: mixed, 2: int} */
    private function peek(): array
    {
        return $this->tokens[$this->position];
    }

    private function accept(string $op): bool
    {
        $token = $this->peek();
        if (($token[0] === 'op' || $token[0] === 'ident') && $token[1] === $op) {
            $this->position++;

            return true;
        }

        return false;
    }

    private function expect(string $op): void
    {
        if (! $this->accept($op)) {
            throw new RuleSyntaxException('« '.$op.' » attendu, trouvé « '.$this->peek()[1].' »');
        }
    }

    private function parseOr(): array
    {
        $node = $this->parseAnd();
        while ($this->accept('||')) {
            $node = ['type' => 'logic', 'op' => '||', 'left' => $node, 'right' => $this->parseAnd()];
        }

        return $node;
    }

    private function parseAnd(): array
    {
        $node = $this->parseComparison();
        while ($this->accept('&&')) {
            $node = ['type' => 'logic', 'op' => '&&', 'left' => $node, 'right' => $this->parseComparison()];
        }

        return $node;
    }

    private function parseComparison(): array
    {
        $left = $this->parseUnary();

        foreach (['==', '!=', '<=', '>=', '<', '>', 'in'] as $op) {
            if ($this->accept($op)) {
                return ['type' => 'binary', 'op' => $op, 'left' => $left, 'right' => $this->parseUnary()];
            }
        }

        if ($this->accept('is')) {
            $type = $this->peek();
            if (! in_array($type[1], self::TYPES, true)) {
                throw new RuleSyntaxException('type inconnu après « is » : '.implode(', ', self::TYPES));
            }
            $this->position++;

            return ['type' => 'is', 'value' => $left, 'kind' => $type[1]];
        }

        return $left;
    }

    private function parseUnary(): array
    {
        if ($this->accept('!')) {
            return ['type' => 'not', 'value' => $this->parseUnary()];
        }

        return $this->parsePrimary();
    }

    private function parsePrimary(): array
    {
        [$kind, $value] = $this->peek();

        if ($kind === 'string' || $kind === 'number') {
            $this->position++;

            return ['type' => 'literal', 'value' => $value];
        }

        if ($this->accept('(')) {
            $node = $this->parseOr();
            $this->expect(')');

            return $node;
        }

        if ($this->accept('[')) {
            $items = [];
            if (! $this->accept(']')) {
                do {
                    $items[] = $this->parseOr();
                } while ($this->accept(','));
                $this->expect(']');
            }

            return ['type' => 'list', 'items' => $items];
        }

        if ($kind === 'ident') {
            $this->position++;
            if (in_array($value, ['true', 'false', 'null'], true)) {
                return ['type' => 'literal', 'value' => match ($value) {
                    'true' => true,
                    'false' => false,
                    default => null,
                }];
            }
            if (! in_array($value, self::ROOTS, true)) {
                throw new RuleSyntaxException('variable inconnue « '.$value.' » (utilisez '.implode(', ', self::ROOTS).')');
            }

            $path = [$value];
            while ($this->accept('.')) {
                $segment = $this->peek();
                if ($segment[0] !== 'ident') {
                    throw new RuleSyntaxException('nom de champ attendu après « . »');
                }
                $this->position++;
                $path[] = $segment[1];
            }

            return ['type' => 'path', 'path' => $path];
        }

        throw new RuleSyntaxException($kind === 'end' ? 'la règle est incomplète' : 'symbole inattendu « '.$value.' »');
    }

    // --- Evaluation --------------------------------------------------------

    private function evaluate(array $node, array $context): mixed
    {
        return match ($node['type']) {
            'literal' => $node['value'],
            'list' => array_map(fn (array $item) => $this->evaluate($item, $context), $node['items']),
            'path' => $this->resolve($node['path'], $context),
            'not' => $this->evaluate($node['value'], $context) !== true,
            'is' => $this->isType($this->evaluate($node['value'], $context), $node['kind']),
            'logic' => $node['op'] === '&&'
                ? $this->evaluate($node['left'], $context) === true && $this->evaluate($node['right'], $context) === true
                : $this->evaluate($node['left'], $context) === true || $this->evaluate($node['right'], $context) === true,
            'binary' => $this->compare($node['op'], $this->evaluate($node['left'], $context), $this->evaluate($node['right'], $context)),
        };
    }

    private function resolve(array $path, array $context): mixed
    {
        $value = $context;
        foreach ($path as $segment) {
            if (! is_array($value) || ! array_key_exists($segment, $value)) {
                return null;
            }
            $value = $value[$segment];
        }

        return $value;
    }

    private function compare(string $op, mixed $left, mixed $right): bool
    {
        if ($op === 'in') {
            return match (true) {
                is_array($right) && array_is_list($right) => in_array($left, $right, true)
                    || (is_int($left) || is_float($left)) && in_array((float) $left, array_map(fn ($v) => is_int($v) ? (float) $v : $v, $right), true),
                is_array($right) => (is_string($left) || is_int($left)) && array_key_exists($left, $right),
                is_string($right) => is_string($left) && str_contains($right, $left),
                default => false,
            };
        }

        $numbers = (is_int($left) || is_float($left)) && (is_int($right) || is_float($right));
        if ($numbers) {
            [$left, $right] = [(float) $left, (float) $right];
        }

        return match ($op) {
            '==' => $left === $right,
            '!=' => $left !== $right,
            default => ($numbers || (is_string($left) && is_string($right))) && match ($op) {
                '<' => $left < $right,
                '<=' => $left <= $right,
                '>' => $left > $right,
                '>=' => $left >= $right,
            },
        };
    }

    private function isType(mixed $value, string $kind): bool
    {
        return match ($kind) {
            'string' => is_string($value),
            'number' => is_int($value) || is_float($value),
            'int' => is_int($value),
            'float' => is_float($value),
            'bool' => is_bool($value),
            'map' => is_array($value) && ($value === [] || ! array_is_list($value)),
            'list' => is_array($value) && array_is_list($value),
            'null' => $value === null,
        };
    }

    // --- Static analysis ---------------------------------------------------

    private function mentions(array $node, string $root): bool
    {
        return match ($node['type']) {
            'path' => $node['path'][0] === $root,
            'list' => array_reduce($node['items'], fn (bool $carry, array $item) => $carry || $this->mentions($item, $root), false),
            'not', 'is' => $this->mentions($node['value'], $root),
            'logic', 'binary' => $this->mentions($node['left'], $root) || $this->mentions($node['right'], $root),
            default => false,
        };
    }

    /** @return list<array<string, mixed>> */
    private function conjuncts(array $node): array
    {
        return $node['type'] === 'logic' && $node['op'] === '&&'
            ? [...$this->conjuncts($node['left']), ...$this->conjuncts($node['right'])]
            : [$node];
    }

    private function pathOf(array $node): ?string
    {
        return $node['type'] === 'path' ? implode('.', $node['path']) : null;
    }
}
