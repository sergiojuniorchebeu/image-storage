<?php

namespace App\Http\Middleware;

use App\Models\Project;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureAuthProviderIsEnabled
{
    public function handle(Request $request, Closure $next, string $provider): Response
    {
        /** @var Project|null $project */
        $project = $request->attributes->get('project');

        if ($project === null || ! $project->isAuthProviderEnabled($provider)) {
            $label = config("baas.auth_providers.{$provider}.label", $provider);

            return response()->json([
                'message' => "La méthode de connexion « {$label} » n’est pas activée pour ce projet.",
                'code' => 'provider_disabled',
            ], 403);
        }

        return $next($request);
    }
}
