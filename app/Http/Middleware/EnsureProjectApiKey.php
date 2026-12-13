<?php

namespace App\Http\Middleware;

use App\Models\ProjectApiKey;
use App\Models\ProjectApiKeyLog;
use App\Services\ApiKeyScopes;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureProjectApiKey
{
    /**
     * @param  Closure(Request): Response  $next
     */
    /**
     * @param  string  $source  'query' also accepts ?project_key=… — only for
     *                          browser redirects, and only with public keys.
     */
    public function handle(Request $request, Closure $next, string $type = 'secret', string $source = 'header'): Response
    {
        $plainTextKey = $request->header('X-Project-Key') ?? $request->bearerToken();

        if ($plainTextKey === null && $source === 'query' && $type === 'public') {
            $plainTextKey = $request->query('project_key');
            $plainTextKey = is_string($plainTextKey) ? $plainTextKey : null;
        }
        $prefix = $type === 'public' ? 'pk_live_' : 'sk_live_';

        if ($plainTextKey === null || ! str_starts_with($plainTextKey, $prefix)) {
            return response()->json(['message' => 'Une clé API de projet valide est requise.'], 401);
        }

        $apiKey = ProjectApiKey::query()
            ->with(['project.user'])
            ->where('type', $type)
            ->where('key_hash', hash('sha256', $plainTextKey))
            ->first();

        if ($apiKey === null || ! $apiKey->isUsable()) {
            return response()->json(['message' => 'Cette clé API est invalide ou révoquée.'], 401);
        }

        // Browsers announce their origin; only the project's declared web
        // origins (plus the platform-wide list) may call it from a page.
        $origin = $request->headers->get('Origin');
        if ($origin !== null && ! $apiKey->project->allowsOrigin($origin)) {
            return response()->json([
                'message' => "L’origine {$origin} n’est pas autorisée pour ce projet. Ajoutez-la dans les paramètres du projet.",
                'code' => 'origin_not_allowed',
            ], 403);
        }

        $apiKey->forceFill(['last_used_at' => now()])->save();
        $request->attributes->set('project', $apiKey->project);
        $request->attributes->set('api_key', $apiKey);
        $request->setUserResolver(fn () => $apiKey->project->user);

        if ($type === 'secret' && ! $apiKey->allows($scope = ApiKeyScopes::required($request))) {
            $response = response()->json([
                'message' => $scope === null
                    ? 'Cette clé serveur a des droits limités : cet appel demande une clé à accès complet.'
                    : "Cette clé serveur n’a pas le droit « {$scope} ».",
                'code' => 'scope_denied',
            ], 403);
        } else {
            $response = $next($request);
        }

        // Server keys keep a journal of their calls (apps' project key does not).
        if ($type === 'secret') {
            ProjectApiKeyLog::record($apiKey, $request, $response->getStatusCode());
        }

        if ($origin !== null) {
            $response->headers->set('Access-Control-Allow-Origin', $origin);
            $response->headers->set('Vary', 'Origin', false);
        }

        return $response;
    }
}
