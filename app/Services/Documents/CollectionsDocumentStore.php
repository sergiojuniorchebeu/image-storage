<?php

namespace App\Services\Documents;

use App\Models\ProjectDatabase;
use App\Models\ProjectDatabaseCollection;
use App\Services\ProjectDatabaseService;

/** Documents kept as JSON in a Collections base (one "records" table). */
final class CollectionsDocumentStore implements DocumentStore
{
    public function __construct(
        private readonly ProjectDatabaseService $databases,
        private readonly ProjectDatabase $database,
    ) {}

    public function exists(string $collection): bool
    {
        return $this->target($collection) !== null;
    }

    public function collections(): array
    {
        return $this->database->collections()->orderBy('slug')->pluck('slug')->all();
    }

    public function page(string $collection, ?string $owner, int $page, int $perPage): array
    {
        $target = $this->target($collection);

        return $target === null
            ? ['data' => [], 'meta' => ['page' => 1, 'per_page' => $perPage, 'total' => 0, 'last_page' => 1]]
            : $this->databases->documents($this->database, $target, $owner, $page, $perPage);
    }

    public function find(string $collection, string $id, ?string $owner): ?array
    {
        $target = $this->target($collection);

        return $target === null ? null : $this->databases->document($this->database, $target, $id, $owner);
    }

    public function insert(string $collection, array $data, ?string $owner): array
    {
        $target = $this->databases->collection($this->database, $collection, create: true);
        $document = $this->databases->insert($this->database, $target, $data);

        if ($owner !== null) {
            $this->databases->setOwner($this->database, $document['id'], $owner);
        }

        return [...$document, 'owner' => $owner];
    }

    public function replace(string $collection, string $id, array $data): void
    {
        $this->databases->updateRecord($this->database, $this->target($collection), $id, $data);
    }

    public function delete(string $collection, string $id): void
    {
        $this->databases->delete($this->database, $this->target($collection), $id);
    }

    private function target(string $collection): ?ProjectDatabaseCollection
    {
        return $this->databases->collection($this->database, $collection, create: false);
    }
}
