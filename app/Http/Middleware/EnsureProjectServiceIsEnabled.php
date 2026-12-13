<?php

namespace App\Http\Middleware;

use App\Models\Project;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureProjectServiceIsEnabled
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next, string $service): Response
    {
        /** @var Project|null $project */
        $project = $request->attributes->get('project');

        if ($project === null || ! $project->isServiceEnabled($service)) {
            return response()->json([
                'message' => "Le service {$service} doit être activé dans le dashboard du projet.",
            ], 403);
        }

        return $next($request);
    }
}
