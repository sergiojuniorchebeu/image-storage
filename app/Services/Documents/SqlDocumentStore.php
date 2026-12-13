<?php

namespace App\Services\Documents;

use App\Models\ProjectDatabase;
use App\Services\ProjectDatabaseService;
use Illuminate\Support\Str;
use PDO;
use RuntimeException;

/**
 * Documents in a SQL base: each collection is a real table, created on first
 * write, with one column per field (added as new fields appear). Rows stay
 * plain SQL for the console's editor; a small side table remembers which
 * columns hold booleans or JSON so apps get the same types back.
 *
 *   notes(id TEXT PRIMARY KEY, owner TEXT, created_at TEXT, updated_at TEXT, text TEXT, done INTEGER, …)
 */
final class SqlDocumentStore implements DocumentStore
{
    public const META = '_cloudbase_columns';

    private const SYSTEM = ['id', 'owner', 'created_at', 'updated_at'];

    private ?PDO $pdo = null;

    /** @var array<string, array<string, array{type: string, pk: bool}>> */
    private array $columns = [];

    public function __construct(
        private readonly ProjectDatabaseService $databases,
        private readonly ProjectDatabase $database,
    ) {}

    public function exists(string $collection): bool
    {
        try {
            return $this->columnsOf($this->table($collection)) !== [];
        } catch (RuntimeException) {
            return false;
        }
    }

    public function collections(): array
    {
        return array_values(array_filter(
            array_column($this->databases->tables($this->database), 'name'),
            fn (string $table) => preg_match('/^[a-z][a-z0-9_]{0,62}$/', $table) === 1,
        ));
    }

    public function page(string $collection, ?string $owner, int $page, int $perPage): array
    {
        $table = $this->table($collection);
        $page = max(1, $page);
        $perPage = min(max(1, $perPage), 100);

        if (! $this->exists($collection) || ($owner !== null && ! $this->hasColumn($table, 'owner'))) {
            return ['data' => [], 'meta' => ['page' => 1, 'per_page' => $perPage, 'total' => 0, 'last_page' => 1]];
        }

        $where = $owner !== null ? ' WHERE owner = :owner' : '';
        $count = $this->pdo()->prepare('SELECT COUNT(*) FROM '.$this->quote($table).$where);
        $count->execute($owner !== null ? ['owner' => $owner] : []);
        $total = (int) $count->fetchColumn();
        $lastPage = max(1, (int) ceil($total / $perPage));
        $page = min($page, $lastPage);

        $order = $this->hasColumn($table, 'created_at') ? 'created_at DESC, rowid DESC' : 'rowid DESC';
        $rows = $this->pdo()->prepare('SELECT '.$this->idExpression($table).' AS "__id", * FROM '.$this->quote($table).$where.' ORDER BY '.$order.' LIMIT :limit OFFSET :offset');
        if ($owner !== null) {
            $rows->bindValue(':owner', $owner);
        }
        $rows->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $rows->bindValue(':offset', ($page - 1) * $perPage, PDO::PARAM_INT);
        $rows->execute();

        return [
            'data' => array_map(fn (array $row) => $this->format($table, $row), $rows->fetchAll(PDO::FETCH_ASSOC)),
            'meta' => ['page' => $page, 'per_page' => $perPage, 'total' => $total, 'last_page' => $lastPage],
        ];
    }

    public function find(string $collection, string $id, ?string $owner): ?array
    {
        $table = $this->table($collection);
        if (! $this->exists($collection) || ($owner !== null && ! $this->hasColumn($table, 'owner'))) {
            return null;
        }

        $statement = $this->pdo()->prepare('SELECT '.$this->idExpression($table).' AS "__id", * FROM '.$this->quote($table).' WHERE '.$this->idExpression($table).' = :id'.($owner !== null ? ' AND owner = :owner' : ''));
        $statement->execute(['id' => $id, ...($owner !== null ? ['owner' => $owner] : [])]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);

        return $row === false ? null : $this->format($table, $row);
    }

    public function insert(string $collection, array $data, ?string $owner): array
    {
        $table = $this->table($collection);
        $this->ensureTable($table);
        $this->ensureFields($table, $data);

        $now = now()->toIso8601String();
        $values = ['owner' => $owner, 'created_at' => $now, 'updated_at' => $now, ...$this->encode($data)];
        $textId = $this->idColumn($table) === 'id' && ! str_contains(strtoupper($this->columnsOf($table)['id']['type']), 'INT');
        if ($textId) {
            $values = ['id' => (string) Str::uuid(), ...$values];
        }

        $columns = array_keys($values);
        $this->pdo()->prepare('INSERT INTO '.$this->quote($table).' ('.implode(', ', array_map($this->quote(...), $columns)).') VALUES ('.implode(', ', array_map(fn ($i) => ':v'.$i, array_keys($columns))).')')
            ->execute(array_combine(array_map(fn ($i) => 'v'.$i, array_keys($columns)), array_values($values)));
        $id = $textId ? $values['id'] : (string) $this->pdo()->lastInsertId();

        $this->guardQuota(fn () => $this->delete($collection, $id));

        return $this->find($collection, $id, null);
    }

    public function replace(string $collection, string $id, array $data): void
    {
        $table = $this->table($collection);
        $this->ensureFields($table, $data);

        $fields = array_values(array_filter(array_keys($this->columnsOf($table)), fn (string $name) => ! $this->isSystem($table, $name)));
        $encoded = $this->encode($data);
        $values = [...array_fill_keys($fields, null), ...$encoded];
        if ($this->hasColumn($table, 'updated_at')) {
            $values['updated_at'] = now()->toIso8601String();
        }

        $sets = [];
        $params = ['__id' => $id];
        foreach (array_keys($values) as $index => $column) {
            $sets[] = $this->quote($column).' = :v'.$index;
            $params['v'.$index] = $values[$column];
        }
        $this->pdo()->prepare('UPDATE '.$this->quote($table).' SET '.implode(', ', $sets).' WHERE '.$this->idExpression($table).' = :__id')->execute($params);
        $this->guardQuota();
    }

    public function delete(string $collection, string $id): void
    {
        $table = $this->table($collection);
        $this->pdo()->prepare('DELETE FROM '.$this->quote($table).' WHERE '.$this->idExpression($table).' = :id')->execute(['id' => $id]);
        $this->databases->refreshUsage($this->database);
    }

    // --- Schema -------------------------------------------------------------

    private function table(string $collection): string
    {
        $table = Str::slug($collection, '_');

        if (! preg_match('/^[a-z][a-z0-9_]{0,62}$/', $table) || str_starts_with($table, 'sqlite_') || str_starts_with($table, '_cloudbase')) {
            throw new RuntimeException("« {$collection} » n’est pas un nom de table valide (lettres, chiffres, _).");
        }

        return $table;
    }

    private function ensureTable(string $table): void
    {
        if ($this->columnsOf($table) === []) {
            $this->pdo()->exec('CREATE TABLE '.$this->quote($table).' (id TEXT PRIMARY KEY, owner TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)');
            $this->pdo()->exec('CREATE INDEX '.$this->quote($table.'_owner').' ON '.$this->quote($table).' (owner)');
        } else {
            // A table made by hand in the SQL editor gets the columns apps need.
            foreach (['owner', 'created_at', 'updated_at'] as $column) {
                if (! $this->hasColumn($table, $column)) {
                    $this->pdo()->exec('ALTER TABLE '.$this->quote($table).' ADD COLUMN '.$this->quote($column).' TEXT');
                }
            }
        }
        unset($this->columns[$table]);
    }

    /** @param array<string, mixed> $data */
    private function ensureFields(string $table, array $data): void
    {
        $this->pdo()->exec('CREATE TABLE IF NOT EXISTS '.$this->quote(self::META).' ("table" TEXT NOT NULL, "column" TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY ("table", "column"))');

        foreach ($data as $field => $value) {
            $field = (string) $field;
            if (in_array($field, self::SYSTEM, true) || $field === $this->idColumn($table)) {
                throw new RuntimeException("« {$field} » est un champ réservé (id, owner, created_at, updated_at).");
            }
            if (! preg_match('/^[A-Za-z_][A-Za-z0-9_]{0,62}$/', $field)) {
                throw new RuntimeException("« {$field} » n’est pas un nom de colonne valide (lettres, chiffres, _).");
            }

            $kind = $this->kindOf($value);
            if (! $this->hasColumn($table, $field)) {
                $type = match ($kind) {
                    'int', 'bool' => 'INTEGER',
                    'float' => 'REAL',
                    default => 'TEXT',
                };
                $this->pdo()->exec('ALTER TABLE '.$this->quote($table).' ADD COLUMN '.$this->quote($field).' '.$type);
                unset($this->columns[$table]);
            }
            if (in_array($kind, ['bool', 'json'], true)) {
                $this->pdo()->prepare('INSERT OR REPLACE INTO '.$this->quote(self::META).' ("table", "column", kind) VALUES (:t, :c, :k)')
                    ->execute(['t' => $table, 'c' => $field, 'k' => $kind]);
            }
        }
    }

    private function kindOf(mixed $value): string
    {
        return match (true) {
            is_bool($value) => 'bool',
            is_int($value) => 'int',
            is_float($value) => 'float',
            is_array($value) => 'json',
            default => 'text',
        };
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function encode(array $data): array
    {
        return array_map(fn (mixed $value) => match (true) {
            is_bool($value) => (int) $value,
            is_array($value) => json_encode($value, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            default => $value,
        }, $data);
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private function format(string $table, array $row): array
    {
        $kinds = $this->kinds($table);
        $data = [];
        foreach ($row as $column => $value) {
            if ($column === '__id' || $this->isSystem($table, $column)) {
                continue;
            }
            $data[$column] = match (true) {
                $value === null => null,
                ($kinds[$column] ?? null) === 'bool' => (bool) $value,
                ($kinds[$column] ?? null) === 'json' => json_decode((string) $value, true),
                default => $value,
            };
        }

        return [
            'id' => (string) $row['__id'],
            'data' => $data,
            'owner' => $row['owner'] ?? null,
            'created_at' => $row['created_at'] ?? null,
            'updated_at' => $row['updated_at'] ?? null,
        ];
    }

    /** @return array<string, string> */
    private function kinds(string $table): array
    {
        $exists = $this->pdo()->query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '".self::META."'")->fetchColumn();
        if ($exists === false) {
            return [];
        }
        $statement = $this->pdo()->prepare('SELECT "column", kind FROM '.$this->quote(self::META).' WHERE "table" = :t');
        $statement->execute(['t' => $table]);

        return $statement->fetchAll(PDO::FETCH_KEY_PAIR);
    }

    /** @return array<string, array{type: string, pk: bool}> */
    private function columnsOf(string $table): array
    {
        return $this->columns[$table] ??= collect($this->pdo()->query('PRAGMA table_info('.$this->quote($table).')')->fetchAll(PDO::FETCH_ASSOC))
            ->mapWithKeys(fn (array $column) => [$column['name'] => ['type' => (string) $column['type'], 'pk' => (int) $column['pk'] > 0]])
            ->all();
    }

    private function hasColumn(string $table, string $column): bool
    {
        return array_key_exists($column, $this->columnsOf($table));
    }

    /** The single-column primary key, or null (rowid is used then). */
    private function idColumn(string $table): ?string
    {
        $keys = array_keys(array_filter($this->columnsOf($table), fn (array $column) => $column['pk']));

        return count($keys) === 1 ? $keys[0] : null;
    }

    private function idExpression(string $table): string
    {
        return ($column = $this->idColumn($table)) !== null ? $this->quote($column) : 'rowid';
    }

    private function isSystem(string $table, string $column): bool
    {
        return in_array($column, self::SYSTEM, true) || $column === $this->idColumn($table);
    }

    private function guardQuota(?\Closure $undo = null): void
    {
        $this->databases->refreshUsage($this->database);

        if ($this->database->used_bytes > $this->database->quota_bytes) {
            $undo?->__invoke();
            throw new RuntimeException('Le quota de cette base est dépassé.');
        }
    }

    private function quote(string $identifier): string
    {
        return '"'.str_replace('"', '""', $identifier).'"';
    }

    private function pdo(): PDO
    {
        return $this->pdo ??= $this->databases->connection($this->database);
    }
}
