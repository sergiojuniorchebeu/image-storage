<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Services\AuthAccountService;
use App\Services\AuthSessionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;

/** The signed-in end user managing their own account (session required). */
class AuthAccountController extends Controller
{
    public function __construct(
        private readonly AuthSessionService $sessions,
        private readonly AuthAccountService $accounts,
    ) {}

    public function update(Request $request): JsonResponse
    {
        [$user] = $this->resolve($request);
        $data = $request->validate(['name' => ['present', 'nullable', 'string', 'max:255']]);

        return response()->json(['data' => ['user' => $this->sessions->present($this->accounts->updateProfile($user, $data['name']))]]);
    }

    public function changePassword(Request $request): JsonResponse
    {
        [$user, $token] = $this->resolve($request);
        $data = $request->validate([
            'current_password' => ['nullable', 'string', 'max:255'],
            'password' => ['required', 'string', 'max:255'],
        ]);
        $this->accounts->changePassword($user, $token, $data['current_password'] ?? null, $data['password']);

        return response()->json(['message' => 'Mot de passe enregistré. Vos autres sessions ont été fermées.', 'data' => ['user' => $this->sessions->present($user->refresh())]]);
    }

    public function requestEmailChange(Request $request): JsonResponse
    {
        [$user] = $this->resolve($request);
        $data = $request->validate(['email' => ['required', 'email', 'max:255']]);
        $code = $this->accounts->requestEmailChange($user, $data['email']);

        return response()->json([
            'message' => 'Un code a été envoyé à la nouvelle adresse.',
            ...($code !== null ? ['debug_code' => $code] : []),
        ], 202);
    }

    public function confirmEmailChange(Request $request): JsonResponse
    {
        [$user] = $this->resolve($request);
        $data = $request->validate(['code' => ['required', 'digits:6']]);

        return response()->json(['data' => ['user' => $this->sessions->present($this->accounts->confirmEmailChange($user, $data['code']))]]);
    }

    public function destroy(Request $request): JsonResponse
    {
        [$user] = $this->resolve($request);
        $data = $request->validate(['password' => ['nullable', 'string', 'max:255']]);
        $deleted = $this->accounts->delete($user, $data['password'] ?? null);

        return response()->json(['message' => 'Compte supprimé.', 'data' => ['deleted' => $deleted]]);
    }

    /** @return array{0: ProjectAuthUser, 1: PersonalAccessToken} */
    private function resolve(Request $request): array
    {
        /** @var Project $project */
        $project = $request->attributes->get('project');

        return $this->sessions->fromRequest($request, $project);
    }
}
