<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Services\AuthSessionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Session endpoints for an end user. The project key travels in
 * X-Project-Key, the user's access token in Authorization: Bearer.
 */
class AuthSessionController extends Controller
{
    public function __construct(private readonly AuthSessionService $sessions) {}

    public function me(Request $request): JsonResponse
    {
        [$user] = $this->resolve($request);

        return response()->json(['data' => ['user' => $this->sessions->present($user)]]);
    }

    public function refresh(Request $request): JsonResponse
    {
        [, $token] = $this->resolve($request);

        return response()->json(['data' => $this->sessions->refresh($token)]);
    }

    public function signOut(Request $request): JsonResponse
    {
        [, $token] = $this->resolve($request);
        $token->delete();

        return response()->json(['message' => 'Session fermée.']);
    }

    /** @return array{0: ProjectAuthUser, 1: PersonalAccessToken} */
    private function resolve(Request $request): array
    {
        /** @var Project $project */
        $project = $request->attributes->get('project');

        return $this->sessions->fromRequest($request, $project);
    }
}
