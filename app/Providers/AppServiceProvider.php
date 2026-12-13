<?php

namespace App\Providers;

use App\Services\OAuth\OAuthGateway;
use App\Services\OAuth\SocialiteOAuthGateway;
use Carbon\CarbonImmutable;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Foundation\DevCommands;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(OAuthGateway::class, SocialiteOAuthGateway::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // `php artisan dev` also runs the scheduler, for scheduled functions,
        // and several server workers (PHP_CLI_SERVER_WORKERS, which needs
        // --no-reload) so a realtime connection does not hold the only one.
        DevCommands::artisan('schedule:work', 'scheduler');
        DevCommands::artisan('serve --no-reload', 'server');

        $this->configureDefaults();
    }

    /**
     * Configure default behaviors for production-ready applications.
     */
    protected function configureDefaults(): void
    {
        // Per project and per caller: each end user of an app has their own budget,
        // a server (secret key) shares the project's.
        $caller = fn (Request $request): string => ($request->attributes->get('project')?->id ?? 'none').':'
            .($request->attributes->get('access')?->user?->id ?? ($request->attributes->get('access')?->isServer() ? 'server' : $request->ip()));

        RateLimiter::for('uploads', fn (Request $request) => Limit::perMinute(config('uploads.upload_rate_limit'))
            ->by('uploads:'.$caller($request)));

        RateLimiter::for('database', fn (Request $request) => Limit::perMinute((int) config('baas.database_rate_limit', 120))
            ->by('database:'.$caller($request)));

        // End-user auth endpoints: per project and per IP, to slow down credential stuffing.
        RateLimiter::for('auth', fn (Request $request) => Limit::perMinute((int) config('baas.auth_rate_limit', 20))
            ->by('auth:'.($request->attributes->get('project')?->id ?? 'none').':'.$request->ip()));

        Date::use(CarbonImmutable::class);

        DB::prohibitDestructiveCommands(
            app()->isProduction(),
        );

        Password::defaults(fn (): ?Password => app()->isProduction()
            ? Password::min(12)
                ->mixedCase()
                ->letters()
                ->numbers()
                ->symbols()
                ->uncompromised()
            : null,
        );
    }
}
