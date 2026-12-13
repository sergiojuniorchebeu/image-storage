<?php

namespace App\Http\Middleware;

use App\Exceptions\AuthFlowException;
use App\Models\Project;
use App\Services\AuthSessionService;
use App\Services\ClientAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Storage / Database entry point, for servers and apps alike:
 *  - secret key (Authorization: Bearer sk_live_… or X-Project-Key)  → full access
 *  - project key (pk_live_…) in X-Project-Key, plus the end user's session
 *    in Bearer when signed in                                         → project rules apply
 */
class EnsureProjectAccess
{
    public function __construct(
        private readonly EnsureProjectApiKey $keys,
        private readonly AuthSessionService $sessions,
    ) {}

    public function handle(Request $request, Closure $next, string $service): Response
    {
        $key = $request->header('X-Project-Key') ?? $request->bearerToken();

        if (is_string($key) && str_starts_with($key, 'pk_live_')) {
            return $this->keys->handle($request, function (Request $request) use ($next, $service): Response {
                /** @var Project $project */
                $project = $request->attributes->get('project');

                try {
                    $signedIn = $request->header('X-Project-Key') !== null && $request->bearerToken() !== null;
                    $request->attributes->set('access', ClientAccess::forApp(
                        $project,
                        $service,
                        fn () => $signedIn ? $this->sessions->fromRequest($request, $project)[0] : null,
                    ));
                } catch (AuthFlowException $exception) {
                    return $exception->render();
                }

                return $next($request);
            }, 'public');
        }

        return $this->keys->handle($request, function (Request $request) use ($next): Response {
            $request->attributes->set('access', ClientAccess::server());

            return $next($request);
        }, 'secret');
    }
}
