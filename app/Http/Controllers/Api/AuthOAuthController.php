<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\AuthFlowException;
use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Services\OAuth\OAuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class AuthOAuthController extends Controller
{
    public function __construct(private readonly OAuthService $oauth) {}

    /** Opened in a browser by the app: GET …/authorize?project_key=pk_…&redirect_to=myapp://callback */
    public function authorize(Request $request, string $provider): RedirectResponse|Response
    {
        $data = $request->validate([
            'redirect_to' => ['required', 'string', 'max:1000'],
            'code_challenge' => ['nullable', 'string', 'min:43', 'max:128'],
            'code_challenge_method' => ['nullable', 'string'],
        ]);

        /** @var Project $project */
        $project = $request->attributes->get('project');

        if (! $this->oauth->isAllowedRedirect($project, $data['redirect_to'])) {
            return $this->errorPage('Cette URL de redirection n’est pas autorisée. Ajoutez-la dans la console : Authentication → Méthodes de connexion.');
        }

        try {
            return redirect()->away($this->oauth->authorize(
                $project,
                $provider,
                $data['redirect_to'],
                $data['code_challenge'] ?? null,
                isset($data['code_challenge']) ? ($data['code_challenge_method'] ?? 'S256') : null,
            ));
        } catch (AuthFlowException $exception) {
            $glue = str_contains($data['redirect_to'], '?') ? '&' : '?';

            return redirect()->away($data['redirect_to'].$glue.http_build_query([
                'error' => $exception->errorCode,
                'error_description' => $exception->getMessage(),
            ]));
        }
    }

    /** Where Google/GitHub send the user back. Same URL for every project. */
    public function callback(Request $request, string $provider): RedirectResponse|Response
    {
        $result = $this->oauth->callback(
            $provider,
            (string) $request->query('state', ''),
            $request->query('error') !== null ? (string) $request->query('error') : null,
        );

        return $result['redirect'] !== null
            ? redirect()->away($result['redirect'])
            : $this->errorPage($result['error'] ?? 'Connexion impossible.');
    }

    /** The app trades the one-time code (and its PKCE verifier) for a session. */
    public function exchange(Request $request): JsonResponse
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:128'],
            'code_verifier' => ['nullable', 'string', 'min:43', 'max:128'],
        ]);

        /** @var Project $project */
        $project = $request->attributes->get('project');

        return response()->json(['data' => $this->oauth->exchange($project, $data['code'], $data['code_verifier'] ?? null)]);
    }

    private function errorPage(string $message): Response
    {
        return response()->view('oauth-error', ['message' => $message], 400);
    }
}
