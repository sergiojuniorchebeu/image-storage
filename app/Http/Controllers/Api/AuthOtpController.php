<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Services\AuthOtpService;
use App\Services\AuthSessionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class AuthOtpController extends Controller
{
    public function __construct(
        private readonly AuthOtpService $otpService,
        private readonly AuthSessionService $sessions,
    ) {}

    public function requestCode(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:255'], 'name' => ['nullable', 'string', 'max:255']]);

        try {
            $debugCode = $this->otpService->request($this->project($request), ProjectAuthUser::normalizeEmail($data['email']), $data['name'] ?? null);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 429);
        }

        return response()->json(array_filter([
            'message' => 'Code envoyé par e-mail.',
            'debug_code' => $debugCode,
        ]));
    }

    public function verifyCode(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:255'], 'code' => ['required', 'digits:6']]);

        try {
            $user = $this->otpService->verify($this->project($request), ProjectAuthUser::normalizeEmail($data['email']), $data['code']);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }

        return response()->json(['data' => $this->sessions->start($user, 'email_otp')]);
    }

    private function project(Request $request): Project
    {
        /** @var Project $project */
        $project = $request->attributes->get('project');

        return $project;
    }
}
