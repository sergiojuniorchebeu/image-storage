<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\AuthFlowException;
use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Services\AuthPasswordService;
use App\Services\AuthSessionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class AuthPasswordController extends Controller
{
    public function __construct(
        private readonly AuthPasswordService $passwords,
        private readonly AuthSessionService $sessions,
    ) {}

    public function signUp(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'password' => ['required', 'string', 'max:255'],
            'name' => ['nullable', 'string', 'max:255'],
        ]);

        $result = $this->rateLimited(fn () => $this->passwords->signUp($this->project($request), ProjectAuthUser::normalizeEmail($data['email']), $data['password'], $data['name'] ?? null));

        if ($result['verification_required']) {
            return response()->json(array_filter([
                'message' => 'Compte créé. Un code de vérification a été envoyé par e-mail.',
                'data' => ['user' => $this->sessions->present($result['user']), 'verification_required' => true],
                'debug_code' => $result['debug_code'],
            ]), 201);
        }

        return response()->json(['data' => [...$this->sessions->start($result['user'], 'email_password'), 'verification_required' => false]], 201);
    }

    public function signIn(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:255'], 'password' => ['required', 'string', 'max:255']]);
        $user = $this->passwords->signIn($this->project($request), ProjectAuthUser::normalizeEmail($data['email']), $data['password']);

        return response()->json(['data' => $this->sessions->start($user, 'email_password')]);
    }

    public function resendVerification(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:255']]);
        $code = $this->rateLimited(fn () => $this->passwords->resendVerification($this->project($request), ProjectAuthUser::normalizeEmail($data['email'])));

        return response()->json(array_filter(['message' => 'Si un compte non vérifié existe, un nouveau code a été envoyé.', 'debug_code' => $code]));
    }

    public function verifyEmail(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:255'], 'code' => ['required', 'digits:6']]);
        $user = $this->passwords->verifyEmail($this->project($request), ProjectAuthUser::normalizeEmail($data['email']), $data['code']);

        return response()->json(['data' => $this->sessions->start($user, 'email_password')]);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:255']]);
        $code = $this->rateLimited(fn () => $this->passwords->forgotPassword($this->project($request), ProjectAuthUser::normalizeEmail($data['email'])));

        return response()->json(array_filter(['message' => 'Si un compte existe, un code de réinitialisation a été envoyé.', 'debug_code' => $code]));
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'code' => ['required', 'digits:6'],
            'password' => ['required', 'string', 'max:255'],
        ]);
        $user = $this->passwords->resetPassword($this->project($request), ProjectAuthUser::normalizeEmail($data['email']), $data['code'], $data['password']);

        return response()->json(['message' => 'Mot de passe mis à jour.', 'data' => $this->sessions->start($user, 'email_password')]);
    }

    /**
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    private function rateLimited(callable $callback): mixed
    {
        try {
            return $callback();
        } catch (AuthFlowException $exception) {
            throw $exception;
        } catch (RuntimeException $exception) {
            throw new AuthFlowException($exception->getMessage(), 'too_many_requests', 429);
        }
    }

    private function project(Request $request): Project
    {
        /** @var Project $project */
        $project = $request->attributes->get('project');

        return $project;
    }
}
