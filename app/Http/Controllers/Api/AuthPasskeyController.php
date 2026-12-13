<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectAuthPasskey;
use App\Models\ProjectAuthUser;
use App\Services\AuthSessionService;
use App\Services\PasskeyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuthPasskeyController extends Controller
{
    public function __construct(
        private readonly PasskeyService $passkeys,
        private readonly AuthSessionService $sessions,
    ) {}

    /** Signed-in user: options to create a passkey on this device. */
    public function registrationOptions(Request $request): JsonResponse
    {
        [$user] = $this->sessions->fromRequest($request, $this->project($request));

        return response()->json(['data' => $this->passkeys->registrationOptions($this->project($request), $user)]);
    }

    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_id' => ['required', 'string', 'max:64'],
            'credential' => ['required', 'array'],
            'name' => ['nullable', 'string', 'max:80'],
        ]);
        [$user] = $this->sessions->fromRequest($request, $this->project($request));
        $passkey = $this->passkeys->register($this->project($request), $user, $data['challenge_id'], $data['credential'], $data['name'] ?? null);

        return response()->json(['data' => $this->present($passkey)], 201);
    }

    /** Passkey-only sign-up, step 1: reserves the account and e-mails a code. */
    public function signUpOptions(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:255'], 'name' => ['nullable', 'string', 'max:255']]);
        $result = $this->passkeys->signUpOptions($this->project($request), ProjectAuthUser::normalizeEmail($data['email']), $data['name'] ?? null);

        return response()->json(array_filter([
            'data' => [
                'challenge_id' => $result['challenge_id'],
                'options' => $result['options'],
                'verification_required' => $result['verification_required'],
            ],
            'debug_code' => $result['debug_code'],
        ]));
    }

    /** Step 2: e-mailed code + new credential → account, passkey and session. */
    public function signUp(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_id' => ['required', 'string', 'max:64'],
            'credential' => ['required', 'array'],
            'code' => ['nullable', 'digits:6'],
            'name' => ['nullable', 'string', 'max:80'],
        ]);

        return response()->json([
            'data' => $this->passkeys->signUp($this->project($request), $data['challenge_id'], $data['credential'], $data['code'] ?? null, $data['name'] ?? null),
        ], 201);
    }

    public function loginOptions(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['nullable', 'email', 'max:255']]);

        return response()->json(['data' => $this->passkeys->loginOptions($this->project($request), isset($data['email']) ? ProjectAuthUser::normalizeEmail($data['email']) : null)]);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_id' => ['required', 'string', 'max:64'],
            'credential' => ['required', 'array'],
        ]);

        return response()->json(['data' => $this->passkeys->login($this->project($request), $data['challenge_id'], $data['credential'])]);
    }

    public function index(Request $request): JsonResponse
    {
        [$user] = $this->sessions->fromRequest($request, $this->project($request));

        return response()->json(['data' => $user->passkeys()->latest()->get()->map($this->present(...))]);
    }

    public function destroy(Request $request, string $passkey): JsonResponse
    {
        [$user] = $this->sessions->fromRequest($request, $this->project($request));
        $user->passkeys()->where('uuid', $passkey)->firstOrFail()->delete();

        return response()->json(['message' => 'Passkey supprimée.']);
    }

    /** @return array<string, mixed> */
    private function present(ProjectAuthPasskey $passkey): array
    {
        return $passkey->only(['uuid', 'name', 'transports', 'backed_up', 'last_used_at', 'created_at']);
    }

    private function project(Request $request): Project
    {
        /** @var Project $project */
        $project = $request->attributes->get('project');

        return $project;
    }
}
