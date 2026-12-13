<?php

namespace App\Services;

use App\Models\Project;
use App\Models\ProjectDatabase;
use App\Models\ProjectDatabaseCollection;
use App\Models\ProjectDatabaseMigration;
use App\Services\Documents\CollectionsDocumentStore;
use App\Services\Documents\DocumentStore;
use App\Services\Documents\SqlDocumentStore;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use PDO;
use RuntimeException;

class ProjectDatabaseService
{
    public function create(Project $project, string $name, string $engine = 'collections'): ProjectDatabase
    {
        if ($project->databases()->count() >= config('baas.free_database_limit')) {
            throw new RuntimeException('La limite de bases de votre offre est atteinte.');
        }

        $database = $project->databases()->create([
            'name' => $name,
            'engine' => $engine,
            'quota_bytes' => config('baas.free_database_quota_bytes'),
        ]);

        try {
            if ($engine === 'collections') {
                $this->pdo($database)->exec('CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, collection TEXT NOT NULL, data TEXT NOT NULL, size INTEGER NOT NULL, owner TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)');
                $this->pdo($database)->exec('CREATE INDEX IF NOT EXISTS records_collection_created_at ON records (collection, created_at DESC)');
            }
        } catch (\Throwable $exception) {
            $this->deleteFile($database);
            $database->delete();

            throw $exception;
        }

        $this->refreshUsage($database);

        return $database;
    }

    public function createCollection(ProjectDatabase $database, string $name, string $slug): ProjectDatabaseCollection
    {
        return $database->collections()->create(['name' => $name, 'slug' => $slug]);
    }

    /**
     * The project's document database, created on first use (like Firestore):
     * activating Database is enough, nothing to create by hand.
     */
    /**
     * Where apps read and write documents: the project's Collections base,
     * or else its SQL base (one table per collection). A project without any
     * base gets a Collections base on first use.
     */
    /** The type of base documents go to: 'collections' (also when none exists yet) or 'sqlite'. */
    public function documentEngine(Project $project): string
    {
        return $project->databases()->orderByRaw("engine = 'collections' DESC")->oldest('id')->value('engine') ?? 'collections';
    }

    public function documentStore(Project $project): DocumentStore
    {
        $database = $project->databases()->orderByRaw("engine = 'collections' DESC")->oldest('id')->first()
            ?? $this->create($project, 'Base principale', 'collections');

        if ($database->engine === 'sqlite') {
            return new SqlDocumentStore($this, $database);
        }

        $this->ensureOwnerColumn($database);

        return new CollectionsDocumentStore($this, $database);
    }

    /** A collection by name; created on demand when $create is true. */
    public function collection(ProjectDatabase $database, string $name, bool $create): ?ProjectDatabaseCollection
    {
        $slug = Str::slug($name, '_');
        if ($slug === '') {
            throw new RuntimeException('Nom de collection invalide.');
        }

        $collection = $database->collections()->where('slug', $slug)->first();

        return $collection ?? ($create ? $this->createCollection($database, $name, $slug) : null);
    }

    /**
     * Documents of a collection, newest first; limited to one owner when given.
     *
     * @return array{data: list<array<string, mixed>>, meta: array{page: int, per_page: int, total: int, last_page: int}}
     */
    public function documents(ProjectDatabase $database, ProjectDatabaseCollection $collection, ?string $owner, int $page = 1, int $perPage = 20): array
    {
        $page = max(1, $page);
        $perPage = min(max(1, $perPage), 100);
        $where = ' WHERE collection = :collection'.($owner !== null ? ' AND owner = :owner' : '');
        $params = ['collection' => $collection->slug, ...($owner !== null ? ['owner' => $owner] : [])];
        $pdo = $this->pdo($database);

        $count = $pdo->prepare('SELECT COUNT(*) FROM records'.$where);
        $count->execute($params);
        $total = (int) $count->fetchColumn();
        $lastPage = max(1, (int) ceil($total / $perPage));

        $rows = $pdo->prepare('SELECT id, data, owner, created_at, updated_at FROM records'.$where.' ORDER BY created_at DESC LIMIT :limit OFFSET :offset');
        foreach ($params as $key => $value) {
            $rows->bindValue(':'.$key, $value);
        }
        $rows->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $rows->bindValue(':offset', (min($page, $lastPage) - 1) * $perPage, PDO::PARAM_INT);
        $rows->execute();

        return [
            'data' => array_map(fn (array $record): array => $this->formatRecord($record), $rows->fetchAll(PDO::FETCH_ASSOC)),
            'meta' => ['page' => min($page, $lastPage), 'per_page' => $perPage, 'total' => $total, 'last_page' => $lastPage],
        ];
    }

    /** @return array<string, mixed>|null */
    public function document(ProjectDatabase $database, ProjectDatabaseCollection $collection, string $id, ?string $owner): ?array
    {
        $statement = $this->pdo($database)->prepare('SELECT id, data, owner, created_at, updated_at FROM records WHERE id = :id AND collection = :collection'.($owner !== null ? ' AND owner = :owner' : ''));
        $statement->execute(['id' => $id, 'collection' => $collection->slug, ...($owner !== null ? ['owner' => $owner] : [])]);
        $record = $statement->fetch(PDO::FETCH_ASSOC);

        return $record === false ? null : $this->formatRecord($record);
    }

    /** Records the author of a document created from an app. */
    public function setOwner(ProjectDatabase $database, string $id, string $owner): void
    {
        $this->pdo($database)->prepare('UPDATE records SET owner = :owner WHERE id = :id')->execute(['owner' => $owner, 'id' => $id]);
    }

    /** Collections databases created before ownership existed get the column. */
    private function ensureOwnerColumn(ProjectDatabase $database): void
    {
        $pdo = $this->pdo($database);
        $columns = array_column($pdo->query('PRAGMA table_info(records)')->fetchAll(PDO::FETCH_ASSOC), 'name');

        if (! in_array('owner', $columns, true)) {
            $pdo->exec('ALTER TABLE records ADD COLUMN owner TEXT');
            $pdo->exec('CREATE INDEX IF NOT EXISTS records_collection_owner ON records (collection, owner)');
        }
    }

    /** @return list<array<string, mixed>> */
    public function records(ProjectDatabase $database, ProjectDatabaseCollection $collection, int $limit = 50): array
    {
        $statement = $this->pdo($database)->prepare('SELECT id, data, created_at, updated_at FROM records WHERE collection = :collection ORDER BY created_at DESC LIMIT :limit');
        $statement->bindValue(':collection', $collection->slug);
        $statement->bindValue(':limit', $limit, PDO::PARAM_INT);
        $statement->execute();

        return array_values(array_map(fn (array $record): array => $this->formatRecord($record), $statement->fetchAll(PDO::FETCH_ASSOC)));
    }

    /** @return array{data: list<array<string, mixed>>, meta: array{page: int, per_page: int, total: int, last_page: int}} */
    public function recordsPage(ProjectDatabase $database, ProjectDatabaseCollection $collection, int $page = 1, int $perPage = 20, string $search = ''): array
    {
        $page = max(1, $page);
        $perPage = min(max(1, $perPage), 100);
        $where = ' WHERE collection = :collection';
        $params = ['collection' => $collection->slug];
        if ($search !== '') {
            $where .= ' AND data LIKE :search';
            $params['search'] = '%'.$search.'%';
        }
        $pdo = $this->pdo($database);
        $count = $pdo->prepare('SELECT COUNT(*) FROM records'.$where);
        $count->execute($params);
        $total = (int) $count->fetchColumn();
        $lastPage = max(1, (int) ceil($total / $perPage));
        $page = min($page, $lastPage);
        $rows = $pdo->prepare('SELECT id, data, created_at, updated_at FROM records'.$where.' ORDER BY created_at DESC LIMIT :limit OFFSET :offset');
        foreach ($params as $key => $value) {
            $rows->bindValue(':'.$key, $value);
        }
        $rows->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $rows->bindValue(':offset', ($page - 1) * $perPage, PDO::PARAM_INT);
        $rows->execute();

        return ['data' => array_map(fn (array $record): array => $this->formatRecord($record), $rows->fetchAll(PDO::FETCH_ASSOC)), 'meta' => ['page' => $page, 'per_page' => $perPage, 'total' => $total, 'last_page' => $lastPage]];
    }

    /** @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function insert(ProjectDatabase $database, ProjectDatabaseCollection $collection, array $data): array
    {
        $json = json_encode($data, JSON_THROW_ON_ERROR);
        $size = strlen($json);

        $record = [
            'id' => (string) Str::uuid(),
            'data' => $json,
            'created_at' => now()->toIso8601String(),
            'updated_at' => now()->toIso8601String(),
        ];

        $statement = $this->pdo($database)->prepare('INSERT INTO records (id, collection, data, size, created_at, updated_at) VALUES (:id, :collection, :data, :size, :created_at, :updated_at)');
        $statement->execute([...$record, 'collection' => $collection->slug, 'size' => $size]);
        $this->refreshUsage($database);

        if ($database->used_bytes > $database->quota_bytes) {
            $this->pdo($database)->prepare('DELETE FROM records WHERE id = :id')->execute(['id' => $record['id']]);
            $this->refreshUsage($database);
            throw new RuntimeException('Le quota de cette base est dépassé.');
        }

        return $this->formatRecord($record);
    }

    public function delete(ProjectDatabase $database, ProjectDatabaseCollection $collection, string $recordId): bool
    {
        $statement = $this->pdo($database)->prepare('SELECT size FROM records WHERE id = :id AND collection = :collection');
        $statement->execute(['id' => $recordId, 'collection' => $collection->slug]);
        $record = $statement->fetch(PDO::FETCH_ASSOC);

        if ($record === false) {
            return false;
        }

        $this->pdo($database)->prepare('DELETE FROM records WHERE id = :id AND collection = :collection')->execute(['id' => $recordId, 'collection' => $collection->slug]);
        $this->refreshUsage($database);

        return true;
    }

    /** @return list<array{name: string, columns: list<array{name: string, type: string, nullable: bool, primary: bool}>}> */
    public function tables(ProjectDatabase $database): array
    {
        $statement = $this->pdo($database)->query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '".SqlDocumentStore::META."' ORDER BY name");

        return array_map(function (array $table) use ($database): array {
            $name = $table['name'];
            $columns = $this->pdo($database)->query('PRAGMA table_info('.$this->quoteIdentifier($name).')')->fetchAll(PDO::FETCH_ASSOC);

            return [
                'name' => $name,
                'columns' => array_map(fn (array $column): array => [
                    'name' => $column['name'],
                    'type' => $column['type'] ?: 'TEXT',
                    'nullable' => (int) $column['notnull'] === 0,
                    'primary' => (int) $column['pk'] > 0,
                ], $columns),
            ];
        }, $statement->fetchAll(PDO::FETCH_ASSOC));
    }

    /** @return list<array<string, mixed>> */
    public function previewTable(ProjectDatabase $database, string $table, int $limit = 20): array
    {
        $tables = collect($this->tables($database))->pluck('name');
        if (! $tables->contains($table)) {
            throw new RuntimeException('La table demandée n’existe pas.');
        }

        $statement = $this->pdo($database)->query('SELECT * FROM '.$this->quoteIdentifier($table).' LIMIT '.min(max($limit, 1), 50));

        /** @var list<array<string, mixed>> $rows */
        $rows = $statement->fetchAll(PDO::FETCH_ASSOC);

        return $rows;
    }

    /** @return array{columns: list<array{name: string, type: string, nullable: bool, primary: bool}>, rows: list<array<string, mixed>>, page: int, per_page: int, total: int, last_page: int} */
    public function browseTable(ProjectDatabase $database, string $table, int $page = 1, int $perPage = 20, string $search = ''): array
    {
        $definition = collect($this->tables($database))->firstWhere('name', $table);
        if ($definition === null) {
            throw new RuntimeException('La table demandée n’existe pas.');
        }
        $columns = $definition['columns'];
        $page = max(1, $page);
        $perPage = min(max(1, $perPage), 100);
        $where = '';
        $params = [];
        if ($search !== '') {
            $where = ' WHERE '.implode(' OR ', array_map(fn (array $column) => 'CAST('.$this->quoteIdentifier($column['name']).' AS TEXT) LIKE :search', $columns));
            $params['search'] = '%'.$search.'%';
        }
        $pdo = $this->pdo($database);
        $count = $pdo->prepare('SELECT COUNT(*) FROM '.$this->quoteIdentifier($table).$where);
        $count->execute($params);
        $total = (int) $count->fetchColumn();
        $lastPage = max(1, (int) ceil($total / $perPage));
        $page = min($page, $lastPage);
        $rows = $pdo->prepare('SELECT * FROM '.$this->quoteIdentifier($table).$where.' LIMIT :limit OFFSET :offset');
        foreach ($params as $key => $value) {
            $rows->bindValue(':'.$key, $value);
        }
        $rows->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $rows->bindValue(':offset', ($page - 1) * $perPage, PDO::PARAM_INT);
        $rows->execute();

        return ['columns' => $columns, 'rows' => $rows->fetchAll(PDO::FETCH_ASSOC), 'page' => $page, 'per_page' => $perPage, 'total' => $total, 'last_page' => $lastPage];
    }

    /** @param array<string, mixed> $data */
    public function updateTableRow(ProjectDatabase $database, string $table, string $record, array $data): bool
    {
        [$columns, $primary] = $this->editableTable($database, $table);
        if ($data === [] || array_diff(array_keys($data), $columns) !== []) {
            throw new RuntimeException('Les données de la ligne sont invalides.');
        }
        unset($data[$primary]);
        if ($data === []) {
            throw new RuntimeException('La clé primaire ne peut pas être la seule valeur modifiée.');
        }
        $sets = [];
        $params = ['record' => $record];
        foreach ($data as $name => $value) {
            $sets[] = $this->quoteIdentifier($name).' = :value_'.count($sets);
            $params['value_'.(count($sets) - 1)] = $value;
        }
        $pdo = $this->pdo($database);
        $pdo->beginTransaction();
        try {
            $statement = $pdo->prepare('UPDATE '.$this->quoteIdentifier($table).' SET '.implode(', ', $sets).' WHERE '.$this->quoteIdentifier($primary).' = :record');
            $statement->execute($params);
            $this->ensureEstimatedQuota($pdo, $database);
            $pdo->commit();
            $this->refreshUsage($database);

            return $statement->rowCount() > 0;
        } catch (\Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            } throw $exception;
        }
    }

    public function deleteTableRow(ProjectDatabase $database, string $table, string $record): bool
    {
        [, $primary] = $this->editableTable($database, $table);
        $statement = $this->pdo($database)->prepare('DELETE FROM '.$this->quoteIdentifier($table).' WHERE '.$this->quoteIdentifier($primary).' = :record');
        $statement->execute(['record' => $record]);
        $this->refreshUsage($database);

        return $statement->rowCount() > 0;
    }

    /** @param array<string, mixed> $data */
    public function updateRecord(ProjectDatabase $database, ProjectDatabaseCollection $collection, string $recordId, array $data): bool
    {
        $json = json_encode($data, JSON_THROW_ON_ERROR);
        $statement = $this->pdo($database)->prepare('SELECT size FROM records WHERE id = :id AND collection = :collection');
        $statement->execute(['id' => $recordId, 'collection' => $collection->slug]);
        if ($statement->fetch(PDO::FETCH_ASSOC) === false) {
            return false;
        }

        $this->pdo($database)->prepare('UPDATE records SET data = :data, size = :size, updated_at = :updated_at WHERE id = :id AND collection = :collection')
            ->execute(['data' => $json, 'size' => strlen($json), 'updated_at' => now()->toIso8601String(), 'id' => $recordId, 'collection' => $collection->slug]);
        $this->refreshUsage($database);
        if ($database->used_bytes > $database->quota_bytes) {
            throw new RuntimeException('Le quota de cette base est dépassé.');
        }

        return true;
    }

    /** @return array{kind: string, rows?: list<array<string, mixed>>, affected?: int, columns?: list<string>} */
    public function executeSql(ProjectDatabase $database, string $sql): array
    {
        $sql = trim($sql);

        if ($sql === '' || str_contains($sql, ';')) {
            throw new RuntimeException('Une seule requête SQL sans point-virgule est autorisée.');
        }

        $this->assertSafeSql($sql);

        $pdo = $this->pdo($database);
        $isRead = preg_match('/^(select|with|explain)\b/i', $sql) === 1;

        if ($isRead && ! preg_match('/\blimit\b/i', $sql)) {
            $sql .= ' LIMIT 200';
        }

        $statement = $pdo->prepare($sql);
        if (! $isRead) {
            $pdo->beginTransaction();
        }
        try {
            $statement->execute();
            if (! $isRead) {
                $this->ensureEstimatedQuota($pdo, $database);
                $pdo->commit();
                $this->refreshUsage($database);
            }
        } catch (\Throwable $exception) {
            if (! $isRead && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }

        if ($isRead) {
            /** @var list<array<string, mixed>> $rows */
            $rows = $statement->fetchAll(PDO::FETCH_ASSOC);

            return [
                'kind' => 'rows',
                'columns' => $rows === [] ? [] : array_keys($rows[0]),
                'rows' => $rows,
            ];
        }

        return ['kind' => 'success', 'affected' => $statement->rowCount()];
    }

    public function applyMigration(ProjectDatabase $database, string $name, string $sql): ProjectDatabaseMigration
    {
        $name = trim($name);
        $sql = trim($sql);
        if ($name === '' || ! preg_match('/^[a-z0-9_-]+$/i', $name) || $sql === '') {
            throw new RuntimeException('Nom de migration ou SQL invalide.');
        }
        $this->assertSafeSql($sql);
        $checksum = hash('sha256', $sql);
        $existing = $database->migrations()->where('name', $name)->first();
        if ($existing) {
            if ($existing->checksum === $checksum) {
                return $existing;
            }
            throw new RuntimeException('Cette migration existe déjà avec un contenu différent.');
        }
        $pdo = $this->pdo($database);
        $pdo->beginTransaction();
        try {
            $pdo->exec($sql);
            $this->ensureEstimatedQuota($pdo, $database);
            $pdo->commit();
            $this->refreshUsage($database);
        } catch (\Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }

        return $database->migrations()->create(['name' => $name, 'checksum' => $checksum, 'executed_at' => now()]);
    }

    public function databasePath(ProjectDatabase $database): string
    {
        return rtrim((string) config('baas.database_path'), DIRECTORY_SEPARATOR).DIRECTORY_SEPARATOR.$database->project->uuid.DIRECTORY_SEPARATOR.$database->uuid.'.sqlite';
    }

    public function backup(ProjectDatabase $database): ?string
    {
        $source = $this->databasePath($database);
        if (! is_file($source)) {
            return null;
        }
        $this->pdo($database)->exec('PRAGMA wal_checkpoint(TRUNCATE)');
        $directory = rtrim((string) config('baas.backup_path'), DIRECTORY_SEPARATOR).DIRECTORY_SEPARATOR.$database->project->uuid.DIRECTORY_SEPARATOR.$database->uuid;
        File::ensureDirectoryExists($directory);
        $target = $directory.DIRECTORY_SEPARATOR.now()->format('Ymd_His').'.sqlite';
        if (! File::copy($source, $target)) {
            throw new RuntimeException('La sauvegarde SQLite a échoué.');
        }

        return $target;
    }

    public function restore(ProjectDatabase $database, UploadedFile $upload): void
    {
        if ($upload->getSize() === false || $upload->getSize() > $database->quota_bytes) {
            throw new RuntimeException('Le fichier dépasse le quota de la base.');
        }
        $source = $upload->getRealPath();
        if ($source === false || file_get_contents($source, false, null, 0, 16) !== "SQLite format 3\000") {
            throw new RuntimeException('Le fichier fourni n’est pas une base SQLite valide.');
        }
        $temp = $this->databasePath($database).'.restore';
        File::ensureDirectoryExists(dirname($temp));
        File::copy($source, $temp);
        try {
            $check = new PDO('sqlite:'.$temp, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
            if ($check->query('PRAGMA quick_check')->fetchColumn() !== 'ok') {
                throw new RuntimeException('La vérification SQLite du fichier a échoué.');
            }
            File::move($temp, $this->databasePath($database));
            $this->refreshUsage($database);
        } finally {
            File::delete($temp);
        }
    }

    public function refreshUsage(ProjectDatabase $database): int
    {
        $base = $this->databasePath($database);
        clearstatcache(true, $base);
        $bytes = collect([$base, $base.'-wal', $base.'-shm'])->sum(fn (string $path) => is_file($path) ? filesize($path) : 0);
        $database->forceFill(['used_bytes' => $bytes])->save();

        return $bytes;
    }

    /** @param list<array{table: string, rows: list<array<string, mixed>>}> $seed */
    public function seed(ProjectDatabase $database, array $seed): int
    {
        $tables = collect($this->tables($database))->keyBy('name');
        $pdo = $this->pdo($database);
        $inserted = 0;
        $pdo->beginTransaction();

        try {
            foreach ($seed as $group) {
                $table = $group['table'] ?? '';
                if (! is_string($table) || ! $tables->has($table)) {
                    throw new RuntimeException("La table {$table} n’existe pas.");
                }

                $allowedColumns = collect($tables[$table]['columns'])->pluck('name')->all();
                foreach ($group['rows'] ?? [] as $row) {
                    if (! is_array($row) || $row === []) {
                        throw new RuntimeException('Chaque ligne du seed doit contenir au moins une colonne.');
                    }
                    $columns = array_keys($row);
                    if (array_diff($columns, $allowedColumns) !== []) {
                        throw new RuntimeException("Le seed contient une colonne inconnue pour {$table}.");
                    }
                    $quoted = implode(', ', array_map($this->quoteIdentifier(...), $columns));
                    $placeholders = implode(', ', array_map(fn (string $column) => ':'.$column, $columns));
                    $pdo->prepare('INSERT INTO '.$this->quoteIdentifier($table)." ({$quoted}) VALUES ({$placeholders})")->execute($row);
                    $inserted++;
                }
            }
            $pdo->commit();
        } catch (\Throwable $exception) {
            $pdo->rollBack();
            throw $exception;
        }

        return $inserted;
    }

    /**
     * Removes every document an end user created, in all of the project's
     * bases: Collections records and SQL rows whose owner is this user.
     */
    public function deleteOwnedBy(Project $project, string $owner): int
    {
        $deleted = 0;

        foreach ($project->databases as $database) {
            $pdo = $this->pdo($database);
            $tables = $database->engine === 'collections'
                ? ['records']
                : collect($this->tables($database))->filter(fn (array $table) => in_array('owner', array_column($table['columns'], 'name'), true))->pluck('name')->all();

            foreach ($tables as $table) {
                $hasOwner = in_array('owner', array_column($pdo->query('PRAGMA table_info('.$this->quoteIdentifier($table).')')->fetchAll(PDO::FETCH_ASSOC), 'name'), true);
                if ($hasOwner) {
                    $statement = $pdo->prepare('DELETE FROM '.$this->quoteIdentifier($table).' WHERE owner = :owner');
                    $statement->execute(['owner' => $owner]);
                    $deleted += $statement->rowCount();
                }
            }
            $this->refreshUsage($database);
        }

        return $deleted;
    }

    /** A connection to the base's SQLite file. */
    public function connection(ProjectDatabase $database): PDO
    {
        return $this->pdo($database);
    }

    private function pdo(ProjectDatabase $database): PDO
    {
        $path = $this->databasePath($database);
        File::ensureDirectoryExists(dirname($path));
        $pdo = new PDO('sqlite:'.$path, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $pdo->exec('PRAGMA journal_mode = WAL');
        $pdo->exec('PRAGMA busy_timeout = 5000');

        return $pdo;
    }

    private function deleteFile(ProjectDatabase $database): void
    {
        File::delete($this->databasePath($database));
    }

    private function quoteIdentifier(string $identifier): string
    {
        return '"'.str_replace('"', '""', $identifier).'"';
    }

    private function ensureEstimatedQuota(PDO $pdo, ProjectDatabase $database): void
    {
        $pageCount = (int) $pdo->query('PRAGMA page_count')->fetchColumn();
        $pageSize = (int) $pdo->query('PRAGMA page_size')->fetchColumn();
        if ($pageCount * $pageSize > $database->quota_bytes) {
            throw new RuntimeException('Le quota de cette base est dépassé.');
        }
    }

    private function assertSafeSql(string $sql): void
    {
        if (preg_match('/\b(attach|detach|pragma|vacuum|load_extension|begin|commit|rollback)\b/i', $sql)) {
            throw new RuntimeException('Cette instruction SQL n’est pas autorisée.');
        }
    }

    /** @return array{0: list<string>, 1: string} */
    private function editableTable(ProjectDatabase $database, string $table): array
    {
        $definition = collect($this->tables($database))->firstWhere('name', $table);
        if ($definition === null) {
            throw new RuntimeException('La table demandée n’existe pas.');
        }
        $primary = array_values(array_filter($definition['columns'], fn (array $column) => $column['primary']));
        if (count($primary) !== 1) {
            throw new RuntimeException('Ajoutez une clé primaire unique à cette table avant de modifier ses lignes dans la console.');
        }

        return [array_column($definition['columns'], 'name'), $primary[0]['name']];
    }

    /** @param array<string, string> $record
     * @return array<string, mixed>
     */
    private function formatRecord(array $record): array
    {
        return [
            'id' => $record['id'],
            'data' => json_decode($record['data'], true, 512, JSON_THROW_ON_ERROR),
            ...(array_key_exists('owner', $record) ? ['owner' => $record['owner']] : []),
            'created_at' => $record['created_at'],
            'updated_at' => $record['updated_at'],
        ];
    }
}
