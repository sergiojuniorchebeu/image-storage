<?php

use App\Http\Middleware\EnsureAccountIsActive;
use App\Http\Middleware\EnsureAuthProviderIsEnabled;
use App\Http\Middleware\EnsureProjectAccess;
use App\Http\Middleware\EnsureProjectApiKey;
use App\Http\Middleware\EnsureProjectServiceIsEnabled;
use App\Http\Middleware\EnsureUserHasProject;
use App\Http\Middleware\EnsureUserIsAdmin;
use App\Http\Middleware\HandleApiPreflight;
use App\Http\Middleware\HandleInertiaRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->web(append: [
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);

        // CORS for the public API is decided per project (EnsureProjectApiKey).
        $middleware->prepend(HandleApiPreflight::class);

        $middleware->alias([
            'admin' => EnsureUserIsAdmin::class,
            'active' => EnsureAccountIsActive::class,
            'project.api-key' => EnsureProjectApiKey::class,
            'service' => EnsureProjectServiceIsEnabled::class,
            'project.ready' => EnsureUserHasProject::class,
            'auth.provider' => EnsureAuthProviderIsEnabled::class,
            'project.access' => EnsureProjectAccess::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
