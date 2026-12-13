<?php

namespace App\Services;

use Illuminate\Http\Request;

/** What a named server key may do. A key without scopes has full access. */
class ApiKeyScopes
{
    public const SCOPES = [
        'storage.read' => 'Lire les fichiers',
        'storage.write' => 'Envoyer et supprimer des fichiers',
        'database.read' => 'Lire la base',
        'database.write' => 'Écrire dans la base',
        'functions.invoke' => 'Appeler les fonctions',
        'functions.manage' => 'Déployer les fonctions, gérer les secrets (CLI)',
        'admin' => 'Administration : rôles, seeders',
    ];

    /** The scope a request needs, or null when only a full-access key may make it. */
    public static function required(Request $request): ?string
    {
        $path = $request->path();
        $mode = in_array($request->getMethod(), ['GET', 'HEAD'], true) ? 'read' : 'write';

        return match (true) {
            str_starts_with($path, 'api/v1/files') => "storage.{$mode}",
            str_starts_with($path, 'api/v1/db/'), str_starts_with($path, 'api/v1/databases') => "database.{$mode}",
            str_starts_with($path, 'api/v1/functions/') => 'functions.invoke',
            str_starts_with($path, 'api/v1/manage/') => 'functions.manage',
            str_starts_with($path, 'api/v1/admin/') => 'admin',
            default => null,
        };
    }

    /**
     * @param  list<mixed>  $scopes
     * @return list<string>
     */
    public static function clean(array $scopes): array
    {
        return array_values(array_intersect(array_keys(self::SCOPES), array_map('strval', $scopes)));
    }
}
