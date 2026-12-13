<?php

namespace App\Services\Documents;

/**
 * Documents as apps see them ({ id, data, owner, created_at, updated_at }),
 * whatever the project's database type: a Collections base or SQL tables.
 */
interface DocumentStore
{
    public function exists(string $collection): bool;

    /** @return list<string> */
    public function collections(): array;

    /** @return array{data: list<array<string, mixed>>, meta: array{page: int, per_page: int, total: int, last_page: int}} */
    public function page(string $collection, ?string $owner, int $page, int $perPage): array;

    /** @return array<string, mixed>|null */
    public function find(string $collection, string $id, ?string $owner): ?array;

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function insert(string $collection, array $data, ?string $owner): array;

    /** Replaces the document's data with $data. @param array<string, mixed> $data */
    public function replace(string $collection, string $id, array $data): void;

    public function delete(string $collection, string $id): void;
}
