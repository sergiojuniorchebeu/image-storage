<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** What an app can use with its project key: the services switched on in the console. */
class ProjectController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        /** @var Project $project */
        $project = $request->attributes->get('project');

        return response()->json(['data' => [
            'name' => $project->name,
            'services' => collect(array_keys(config('baas.services')))
                ->mapWithKeys(fn (string $service) => [$service => $project->isServiceEnabled($service)])
                ->all(),
        ]]);
    }
}
