<?php

namespace App\Services\Functions;

use App\Exceptions\FileUploadException;
use App\Models\File;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Services\AuthRoleService;
use App\Services\Documents\DocumentStore;
use App\Services\FileUploadService;
use App\Services\ProjectDatabaseService;
use App\Services\Realtime\DocumentEvents;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use RuntimeException;

/**
 * What a function reaches through ctx.admin: the project's data with full
 * rights (rules do not apply), like Supabase's service_role or Firebase's
 * Admin SDK. Calls travel over the process pipes, never the network, so no
 * admin key ever exists in the function's environment.
 */
class FunctionAdmin
{
    public function __construct(
        private readonly ProjectDatabaseService $databases,
        private readonly AuthRoleService $roles,
        private readonly FileUploadService $files,
    ) {}

    /**
     * @param  array<string, mixed>  $args
     *
     * @throws RuntimeException with a message for the function
     */
    public function handle(Project $project, string $operation, array $args, int $depth): mixed
    {
        return FunctionTriggers::atDepth($depth, fn () => match (true) {
            str_starts_with($operation, 'db.') => $this->documents($project, substr($operation, 3), $args),
            str_starts_with($operation, 'users.') => $this->users($project, substr($operation, 6), $args),
            str_starts_with($operation, 'files.') => $this->storage($project, substr($operation, 6), $args),
            default => throw new RuntimeException("Opération inconnue : {$operation}."),
        });
    }

    /** @param array<string, mixed> $args */
    private function documents(Project $project, string $operation, array $args): mixed
    {
        $this->requireService($project, 'database', 'Base de données');
        $collection = $this->string($args, 'collection');
        $store = $this->databases->documentStore($project);

        return match ($operation) {
            'list' => $store->exists($collection)
                ? $store->page($collection, isset($args['owner']) ? (string) $args['owner'] : null, max(1, (int) ($args['page'] ?? 1)), min(100, max(1, (int) ($args['perPage'] ?? 20))))
                : ['data' => [], 'meta' => ['page' => 1, 'per_page' => 20, 'total' => 0, 'last_page' => 1]],
            'get' => $store->exists($collection) ? $store->find($collection, $this->string($args, 'id'), null) : null,
            'add' => $this->add($project, $store, $collection, $args),
            'update', 'set' => $this->write($project, $store, $collection, $args, merge: $operation === 'update'),
            'delete' => $this->deleteDocument($project, $store, $collection, $this->string($args, 'id')),
            default => throw new RuntimeException("Opération inconnue : db.{$operation}."),
        };
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function add(Project $project, DocumentStore $store, string $collection, array $args): array
    {
        $owner = isset($args['owner']) ? (string) $args['owner'] : null;
        $document = $store->insert($collection, $this->data($args), $owner);
        DocumentEvents::changed($project, 'created', $collection, $document, actor: 'function');

        return $document;
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function write(Project $project, DocumentStore $store, string $collection, array $args, bool $merge): array
    {
        $id = $this->string($args, 'id');
        $before = $this->findDocument($store, $collection, $id);
        $store->replace($collection, $id, $merge ? [...$before['data'], ...$this->data($args)] : $this->data($args));
        $document = $this->findDocument($store, $collection, $id);
        DocumentEvents::changed($project, 'updated', $collection, $document, $before, 'function');

        return $document;
    }

    private function deleteDocument(Project $project, DocumentStore $store, string $collection, string $id): bool
    {
        $before = $this->findDocument($store, $collection, $id);
        $store->delete($collection, $id);
        DocumentEvents::changed($project, 'deleted', $collection, null, $before, 'function');

        return true;
    }

    /** @param array<string, mixed> $args */
    private function users(Project $project, string $operation, array $args): mixed
    {
        $this->requireService($project, 'auth', 'Authentification');

        if ($operation === 'list') {
            $perPage = min(100, max(1, (int) ($args['perPage'] ?? 20)));
            $page = $project->authUsers()->latest('id')->paginate($perPage, page: max(1, (int) ($args['page'] ?? 1)));

            return [
                'data' => array_map($this->user(...), $page->items()),
                'meta' => ['page' => $page->currentPage(), 'per_page' => $perPage, 'total' => $page->total(), 'last_page' => $page->lastPage()],
            ];
        }

        $uid = $this->string($args, 'uid');
        $user = $project->authUsers()->where('uuid', $uid)->first();

        return match ($operation) {
            'get' => $user === null ? null : $this->user($user),
            'setRoles' => $this->user($this->assignRoles($user ?? throw new RuntimeException("Utilisateur introuvable : {$uid}."), $args)),
            default => throw new RuntimeException("Opération inconnue : users.{$operation}."),
        };
    }

    /** @param array<string, mixed> $args */
    private function assignRoles(ProjectAuthUser $user, array $args): ProjectAuthUser
    {
        try {
            return $this->roles->assign($user, array_values((array) ($args['roles'] ?? [])));
        } catch (ValidationException $exception) {
            throw new RuntimeException(collect($exception->errors())->flatten()->first() ?? 'Rôles invalides.');
        }
    }

    /** @param array<string, mixed> $args */
    private function storage(Project $project, string $operation, array $args): mixed
    {
        $this->requireService($project, 'storage', 'Stockage');

        return match ($operation) {
            'list' => $project->files()->with('author:id,uuid')->latest()->limit(min(200, max(1, (int) ($args['limit'] ?? 50))))->get()->map($this->file(...))->all(),
            'get' => ($file = $this->findFile($project, $args)) === null ? null : $this->file($file),
            'delete' => $this->deleteFile($project, $args),
            'upload' => $this->file($this->upload($project, $args)),
            'read' => $this->read($project, $args),
            default => throw new RuntimeException("Opération inconnue : files.{$operation}."),
        };
    }

    /**
     * Stores bytes sent by the function as a project file: same formats,
     * size limits and quota as an upload from an app.
     *
     * @param  array<string, mixed>  $args
     */
    private function upload(Project $project, array $args): File
    {
        $name = basename(str_replace('\\', '/', $this->string($args, 'name')));
        $bytes = base64_decode((string) ($args['data'] ?? ''), true);
        if ($name === '' || $bytes === false || $bytes === '') {
            throw new RuntimeException('Fichier vide ou illisible.');
        }

        $owner = null;
        if (isset($args['owner'])) {
            $owner = $project->authUsers()->where('uuid', (string) $args['owner'])->first()
                ?? throw new RuntimeException("Utilisateur introuvable : {$args['owner']}.");
        }

        $temp = tempnam(sys_get_temp_dir(), 'cb-fn-');
        try {
            file_put_contents($temp, $bytes);

            return $this->files->store($project->user, $project, new UploadedFile($temp, $name, null, null, true), $owner);
        } catch (FileUploadException $exception) {
            throw new RuntimeException($exception->getMessage());
        } finally {
            @unlink($temp);
        }
    }

    /**
     * A file's content, for a function to transform it (thumbnails…).
     *
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function read(Project $project, array $args): array
    {
        $file = $this->findFile($project, $args) ?? throw new RuntimeException('Fichier introuvable.');
        $bytes = Storage::disk($file->disk)->get($file->path) ?? throw new RuntimeException('Contenu du fichier introuvable.');

        return [...$this->file($file), 'data' => base64_encode($bytes)];
    }

    /** @param array<string, mixed> $args */
    private function deleteFile(Project $project, array $args): bool
    {
        $file = $this->findFile($project, $args) ?? throw new RuntimeException('Fichier introuvable.');
        $this->files->delete($file);

        return true;
    }

    /** @param array<string, mixed> $args */
    private function findFile(Project $project, array $args): ?File
    {
        return $project->files()->with('author:id,uuid')->whereKey((int) ($args['id'] ?? 0))->first();
    }

    /** @return array<string, mixed> */
    private function file(File $file): array
    {
        return ['id' => $file->id, 'name' => $file->original_name, 'size' => $file->size, 'type' => $file->mime_type, 'url' => $file->url, 'owner' => $file->author?->uuid, 'created_at' => $file->created_at?->toIso8601String()];
    }

    /** @return array<string, mixed> */
    private function user(ProjectAuthUser $user): array
    {
        return [
            'uid' => $user->uuid,
            'email' => $user->email,
            'name' => $user->name,
            'roles' => $user->roleList(),
            'email_verified' => $user->email_verified_at !== null,
            'disabled' => $user->disabled_at !== null,
            'created_at' => $user->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function findDocument(DocumentStore $store, string $collection, string $id): array
    {
        return ($store->exists($collection) ? $store->find($collection, $id, null) : null)
            ?? throw new RuntimeException("Document introuvable : {$collection}/{$id}.");
    }

    private function requireService(Project $project, string $service, string $label): void
    {
        if (! $project->isServiceEnabled($service)) {
            throw new RuntimeException("Le service {$label} n’est pas activé dans ce projet.");
        }
    }

    /** @param array<string, mixed> $args */
    private function string(array $args, string $key): string
    {
        $value = $args[$key] ?? null;
        if (! is_string($value) && ! is_int($value)) {
            throw new RuntimeException("Paramètre « {$key} » manquant.");
        }

        return (string) $value;
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<string, mixed>
     */
    private function data(array $args): array
    {
        $data = $args['data'] ?? null;
        if (! is_array($data) || ($data !== [] && array_is_list($data))) {
            throw new RuntimeException('« data » doit être un objet.');
        }

        return $data;
    }
}
