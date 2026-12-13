<?php

namespace App\Services;

use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Models\ProjectSeed;
use App\Services\Functions\FunctionTriggers;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Puts a project in a known state from one JSON document:
 *
 *   {
 *     "roles": ["admin", "editor"],
 *     "users": [{ "ref": "ada", "email": "ada@example.com", "password": "…", "roles": ["admin"] }],
 *     "collections": { "articles": [{ "owner": "@ada", "data": { "title": "Bienvenue", "author": "@ada" } }] }
 *   }
 *
 * "@ref" points to a user of the same seed (as owner, or any string value in
 * data, replaced by the user's uuid). Running twice is safe: users are matched
 * by e-mail, and the documents of the previous run are replaced. Only what the
 * seed created can be reset; real users found by e-mail are never modified.
 */
class ProjectSeeder
{
    public const MAX_USERS = 500;

    public const MAX_DOCUMENTS = 5000;

    public function __construct(
        private readonly ProjectDatabaseService $databases,
        private readonly AuthRoleService $roles,
        private readonly AuthAccountService $accounts,
    ) {}

    /**
     * Readable errors, empty when the seed can run.
     *
     * @return list<string>
     */
    public function validate(Project $project, mixed $seed): array
    {
        if (! is_array($seed) || ($seed !== [] && array_is_list($seed))) {
            return ['Le seed doit être un objet JSON { "users": […], "collections": {…} }.'];
        }

        $errors = [];
        foreach (array_diff(array_keys($seed), ['roles', 'users', 'collections']) as $key) {
            $errors[] = "Clé inconnue « {$key} » (attendu : roles, users, collections).";
        }

        $roles = $project->roles();
        if (isset($seed['roles'])) {
            if (! is_array($seed['roles']) || ! array_is_list($seed['roles'])) {
                $errors[] = '« roles » doit être une liste de noms.';
            } else {
                foreach ($seed['roles'] as $role) {
                    if (! is_string($role) || ! preg_match(AuthRoleService::PATTERN, $role)) {
                        $errors[] = 'roles : « '.json_encode($role, JSON_UNESCAPED_UNICODE).' » n’est pas un nom de rôle valide.';
                    } else {
                        $roles[] = $role;
                    }
                }
            }
        }

        $refs = [];
        $emails = [];
        $users = $seed['users'] ?? [];
        if (! is_array($users) || ($users !== [] && ! array_is_list($users))) {
            $errors[] = '« users » doit être une liste.';
            $users = [];
        }
        if (count($users) > self::MAX_USERS) {
            $errors[] = 'Au plus '.self::MAX_USERS.' utilisateurs par seed.';
        }
        $minLength = (int) $project->authProvider('email_password')->setting('password_min_length');

        foreach ($users as $index => $user) {
            $at = 'users['.$index.']';
            if (! is_array($user) || array_is_list($user)) {
                $errors[] = "{$at} doit être un objet.";

                continue;
            }
            foreach (array_diff(array_keys($user), ['ref', 'email', 'password', 'name', 'roles', 'verified', 'disabled']) as $key) {
                $errors[] = "{$at} : champ inconnu « {$key} ».";
            }
            $email = is_string($user['email'] ?? null) ? ProjectAuthUser::normalizeEmail($user['email']) : null;
            if ($email === null || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $errors[] = "{$at} : « email » valide requis.";
            } elseif (isset($emails[$email])) {
                $errors[] = "{$at} : l’adresse {$email} apparaît deux fois.";
            } else {
                $emails[$email] = true;
            }
            if (isset($user['ref'])) {
                if (! is_string($user['ref']) || ! preg_match('/^[A-Za-z0-9_-]{1,64}$/', $user['ref'])) {
                    $errors[] = "{$at} : « ref » doit contenir lettres, chiffres, - ou _.";
                } elseif (isset($refs[$user['ref']])) {
                    $errors[] = "{$at} : la ref « {$user['ref']} » est déjà utilisée.";
                } else {
                    $refs[$user['ref']] = true;
                }
            }
            if (isset($user['password']) && (! is_string($user['password']) || mb_strlen($user['password']) < $minLength)) {
                $errors[] = "{$at} : le mot de passe doit contenir au moins {$minLength} caractères.";
            }
            if (isset($user['name']) && ! is_string($user['name'])) {
                $errors[] = "{$at} : « name » doit être un texte.";
            }
            foreach (['verified', 'disabled'] as $flag) {
                if (isset($user[$flag]) && ! is_bool($user[$flag])) {
                    $errors[] = "{$at} : « {$flag} » doit valoir true ou false.";
                }
            }
            if (isset($user['roles'])) {
                $unknown = is_array($user['roles']) ? array_diff($user['roles'], $roles) : ['?'];
                if ($unknown !== []) {
                    $errors[] = "{$at} : rôle inconnu (".implode(', ', array_map('strval', $unknown)).'). Déclarez-le dans « roles » ou dans la console.';
                }
            }
        }

        $collections = $seed['collections'] ?? [];
        if (! is_array($collections) || ($collections !== [] && array_is_list($collections))) {
            $errors[] = '« collections » doit être un objet { "nom": [documents] }.';
            $collections = [];
        }
        if ($collections !== [] && ! $project->isServiceEnabled('database')) {
            $errors[] = 'Activez le service Database pour créer des documents.';
        }

        // On a SQL base, each field becomes a column: check names up front.
        $sql = $collections !== [] && $this->databases->documentEngine($project) === 'sqlite';

        $count = 0;
        foreach ($collections as $name => $documents) {
            if (! preg_match('/^[a-z][a-z0-9_]{0,62}$/', (string) $name)) {
                $errors[] = "collections : « {$name} » n’est pas un nom valide (minuscules, chiffres, _).";

                continue;
            }
            if (! is_array($documents) || ! array_is_list($documents)) {
                $errors[] = "collections.{$name} doit être une liste de documents.";

                continue;
            }
            foreach ($documents as $index => $document) {
                $count++;
                $at = "collections.{$name}[{$index}]";
                if (! is_array($document) || ($document !== [] && array_is_list($document))) {
                    $errors[] = "{$at} doit être un objet.";

                    continue;
                }
                [$owner, $data] = $this->split($document);
                if ($data === null) {
                    $errors[] = "{$at} : « data » doit être un objet.";
                }
                if ($owner !== null && (! is_string($owner) || ! str_starts_with($owner, '@') || ! isset($refs[substr($owner, 1)]))) {
                    $errors[] = "{$at} : « owner » doit être « @ref » d’un utilisateur de ce seed.";
                }
                foreach ($sql && is_array($data) ? array_keys($data) : [] as $field) {
                    if (in_array($field, ['id', 'owner', 'created_at', 'updated_at'], true)) {
                        $errors[] = "{$at} : « {$field} » est réservé dans une table SQL (id, owner, created_at, updated_at).";
                    } elseif (! preg_match('/^[A-Za-z_][A-Za-z0-9_]{0,62}$/', (string) $field)) {
                        $errors[] = "{$at} : « {$field} » ne peut pas être un nom de colonne SQL (lettres, chiffres, _, sans espace ni chiffre au début).";
                    }
                }
            }
        }
        if ($count > self::MAX_DOCUMENTS) {
            $errors[] = 'Au plus '.self::MAX_DOCUMENTS.' documents par seed.';
        }

        return $errors;
    }

    /**
     * @return array{users_created: int, users_updated: int, users_kept: int, documents: int, documents_replaced: int}
     */
    public function run(ProjectSeed $seed): array
    {
        // Test data must not send welcome e-mails or the like: no triggers.
        return FunctionTriggers::muted(fn () => $this->apply($seed));
    }

    /**
     * @return array{users_created: int, users_updated: int, users_kept: int, documents: int, documents_replaced: int}
     */
    private function apply(ProjectSeed $seed): array
    {
        $project = $seed->project;
        $content = json_decode($seed->content, true);
        $errors = json_last_error() === JSON_ERROR_NONE ? $this->validate($project, $content) : ['JSON invalide : '.json_last_error_msg().'.'];
        if ($errors !== []) {
            throw new SeedException($errors);
        }

        $result = ['users_created' => 0, 'users_updated' => 0, 'users_kept' => 0, 'documents' => 0, 'documents_replaced' => 0];
        $store = ($content['collections'] ?? []) !== [] ? $this->databases->documentStore($project) : null;
        /** @var list<array{0: string, 1: string}> $inserted */
        $inserted = [];

        // All or nothing: users, roles and seed bookkeeping live in one
        // transaction; documents written to the project base before a failure
        // are removed again, so a failed run leaves no half-seeded project.
        try {
            DB::transaction(function () use ($seed, $project, $content, $store, &$result, &$inserted): void {
                // Roles named in the seed are added to the project (never removed).
                $newRoles = array_values(array_unique([...$project->roles(), ...($content['roles'] ?? [])]));
                if ($newRoles !== $project->roles()) {
                    $this->roles->define($project, $newRoles, $project->defaultRoles());
                    $project->refresh();
                }

                $refs = $this->upsertUsers($seed, $project, $content['users'] ?? [], $result);

                if ($store !== null) {
                    $result['documents_replaced'] = $this->removeDocuments($seed, $store);

                    foreach ($content['collections'] as $collection => $documents) {
                        foreach ($documents as $index => $document) {
                            [$owner, $data] = $this->split($document);
                            try {
                                $created = $store->insert($collection, $this->resolve($data, $refs), $owner !== null ? $refs[substr($owner, 1)] : null);
                            } catch (RuntimeException $exception) {
                                throw new SeedException(["collections.{$collection}[{$index}] : {$exception->getMessage()}"]);
                            }
                            $inserted[] = [$collection, (string) $created['id']];
                            $seed->items()->create(['kind' => 'document', 'collection' => $collection, 'item_id' => (string) $created['id']]);
                            $result['documents']++;
                        }
                    }
                }
            });
        } catch (\Throwable $exception) {
            foreach ($inserted as [$collection, $id]) {
                try {
                    $store?->delete($collection, $id);
                } catch (RuntimeException) {
                    // Already gone.
                }
            }

            throw $exception;
        }

        $seed->forceFill(['last_run_at' => now(), 'last_result' => $result])->save();

        return $result;
    }

    /**
     * Creates the seed's users, or updates those it created before. Real
     * accounts with the same e-mail are only used to resolve refs.
     *
     * @param  list<array<string, mixed>>  $users
     * @param  array<string, int>  $result
     * @return array<string, string> ref => uuid
     */
    private function upsertUsers(ProjectSeed $seed, Project $project, array $users, array &$result): array
    {
        $tracked = $seed->items()->where('kind', 'user')->pluck('item_id')->all();
        $refs = [];

        foreach ($users as $entry) {
            $email = ProjectAuthUser::normalizeEmail($entry['email']);
            $user = $project->authUsers()->where('email', $email)->first();

            if ($user !== null && ! in_array($user->uuid, $tracked, true)) {
                $result['users_kept']++;
            } else {
                $created = $user === null;
                $user ??= new ProjectAuthUser(['email' => $email]);
                $user->project_id = $project->id;
                $user->forceFill([
                    'name' => $entry['name'] ?? null,
                    'password' => $entry['password'] ?? null,
                    'roles' => $entry['roles'] ?? $project->defaultRoles(),
                    'email_verified_at' => ($entry['verified'] ?? true) ? ($user->email_verified_at ?? now()) : null,
                    'disabled_at' => ($entry['disabled'] ?? false) ? ($user->disabled_at ?? now()) : null,
                ])->save();

                if ($created) {
                    $seed->items()->create(['kind' => 'user', 'item_id' => $user->uuid]);
                    $result['users_created']++;
                } else {
                    $result['users_updated']++;
                }
            }

            if (isset($entry['ref'])) {
                $refs[$entry['ref']] = $user->uuid;
            }
        }

        return $refs;
    }

    /**
     * Removes what the seed created: its documents, then its users (with any
     * data they made). Real accounts it only referred to stay untouched.
     *
     * @return array{users: int, documents: int}
     */
    public function reset(ProjectSeed $seed): array
    {
        return FunctionTriggers::muted(fn () => $this->remove($seed));
    }

    /** @return array{users: int, documents: int} */
    private function remove(ProjectSeed $seed): array
    {
        $project = $seed->project;
        $documents = $project->databases()->exists() ? $this->removeDocuments($seed, $this->databases->documentStore($project)) : 0;

        $users = 0;
        foreach ($seed->items()->where('kind', 'user')->get() as $item) {
            $user = $project->authUsers()->where('uuid', $item->item_id)->first();
            if ($user !== null) {
                $this->accounts->delete($user, requirePassword: false, withData: true, notify: false);
                $users++;
            }
            $item->delete();
        }

        $seed->forceFill(['last_result' => ['reset' => true, 'users' => $users, 'documents' => $documents]])->save();

        return ['users' => $users, 'documents' => $documents];
    }

    /**
     * The project as a seed: users (without passwords) and their documents,
     * owners written as "@ref". Up to 1 000 documents per collection.
     *
     * @return array<string, mixed>
     */
    public function export(Project $project): array
    {
        $refs = [];
        $users = $project->authUsers()->orderBy('id')->get()->map(function (ProjectAuthUser $user) use (&$refs): array {
            $ref = $this->uniqueRef(strstr($user->email, '@', true) ?: 'user', $refs);
            $refs[$user->uuid] = $ref;

            return array_filter([
                'ref' => $ref,
                'email' => $user->email,
                'name' => $user->name,
                'roles' => $user->roleList() ?: null,
                'verified' => $user->email_verified_at !== null,
                'disabled' => $user->disabled_at !== null ? true : null,
            ], fn ($value) => $value !== null);
        })->all();

        $collections = [];
        if ($project->databases()->exists()) {
            $store = $this->databases->documentStore($project);
            foreach ($store->collections() as $collection) {
                $documents = [];
                for ($page = 1; $page <= 10; $page++) {
                    $batch = $store->page($collection, null, $page, 100);
                    foreach (array_reverse($batch['data']) as $document) {
                        $documents[] = array_filter([
                            'owner' => isset($refs[$document['owner'] ?? '']) ? '@'.$refs[$document['owner']] : null,
                            'data' => $document['data'],
                        ], fn ($value) => $value !== null);
                    }
                    if ($page >= $batch['meta']['last_page']) {
                        break;
                    }
                }
                if ($documents !== []) {
                    $collections[$collection] = $documents;
                }
            }
        }

        return array_filter([
            'roles' => $project->roles(),
            'users' => $users,
            'collections' => $collections ?: null,
        ], fn ($value) => $value !== null);
    }

    private function removeDocuments(ProjectSeed $seed, Documents\DocumentStore $store): int
    {
        $removed = 0;
        foreach ($seed->items()->where('kind', 'document')->get() as $item) {
            try {
                if ($store->find($item->collection, $item->item_id, null) !== null) {
                    $store->delete($item->collection, $item->item_id);
                    $removed++;
                }
            } catch (RuntimeException) {
                // The collection was dropped by hand: nothing left to remove.
            }
            $item->delete();
        }

        return $removed;
    }

    /**
     * { "owner": …, "data": {…} } or, for short, the data itself.
     *
     * @param  array<string, mixed>  $document
     * @return array{0: mixed, 1: array<string, mixed>|null}
     */
    private function split(array $document): array
    {
        if (array_key_exists('data', $document) && array_diff(array_keys($document), ['owner', 'data']) === []) {
            $data = $document['data'];

            return [$document['owner'] ?? null, is_array($data) && ($data === [] || ! array_is_list($data)) ? $data : null];
        }

        return [null, $document];
    }

    /**
     * Replaces "@ref" strings by the user's uuid, at any depth.
     *
     * @param  array<string, string>  $refs
     */
    private function resolve(mixed $value, array $refs): mixed
    {
        if (is_string($value) && str_starts_with($value, '@') && isset($refs[substr($value, 1)])) {
            return $refs[substr($value, 1)];
        }

        return is_array($value) ? array_map(fn ($item) => $this->resolve($item, $refs), $value) : $value;
    }

    /** @param array<string, string> $taken */
    private function uniqueRef(string $base, array $taken): string
    {
        $base = preg_replace('/[^A-Za-z0-9_-]/', '_', $base) ?: 'user';
        $ref = $base;
        for ($i = 2; in_array($ref, $taken, true); $i++) {
            $ref = "{$base}{$i}";
        }

        return $ref;
    }
}
