<?php

namespace App\Http\Controllers;

use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Services\AuthAccountService;
use App\Services\AuthPasswordService;
use App\Services\AuthRoleService;
use App\Services\OAuth\OAuthService;
use App\Services\PasskeyService;
use App\Services\ProjectContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;
use RuntimeException;

class DashboardAuthController extends Controller
{
    public function index(Request $request, ProjectContext $context, PasskeyService $passkeys): Response
    {
        $project = $context->current($request);

        return Inertia::render('dashboard/auth', [
            'enabled' => $project->isServiceEnabled('auth'),
            'usersCount' => $project->authUsers()->count(),
            'verifiedUsersCount' => $project->authUsers()->whereNotNull('email_verified_at')->count(),
            'activeUsersCount' => $project->authUsers()->where('last_sign_in_at', '>=', now()->subDays(30))->count(),
            'providers' => collect(config('baas.auth_providers'))->map(function (array $definition, string $key) use ($project, $passkeys) {
                $model = $project->authProvider($key);
                $oauth = (bool) ($definition['oauth'] ?? false);

                return [
                    'key' => $key,
                    'label' => $definition['label'],
                    'available' => $definition['available'],
                    'enabled' => $project->isAuthProviderEnabled($key),
                    'settings' => [...$definition['settings'], ...($model->settings ?? [])],
                    'oauth' => $oauth ? [
                        'callback_url' => OAuthService::callbackUrl($key),
                        'has_secret' => ! empty($model->secrets['client_secret']),
                    ] : null,
                    'passkey' => $key === 'passkey' ? [
                        'allowed_origins' => $model->setting('rp_id') ? $passkeys->allowedOrigins($project) : [],
                        'association' => $passkeys->associationFiles($project),
                        'count' => $project->authPasskeys()->count(),
                    ] : null,
                ];
            })->values(),
            'redirectUrls' => $project->auth_redirect_urls ?? [],
            'roles' => $project->roles(),
            'defaultRoles' => $project->defaultRoles(),
            'roleCounts' => $project->authUsers()->whereNotNull('roles')->pluck('roles')->flatten()->countBy()->all(),
            'users' => $project->authUsers()
                ->withCount('tokens')
                ->with([
                    'identities:id,project_auth_user_id,provider,email',
                    'passkeys:id,uuid,project_auth_user_id,name,backed_up,last_used_at,created_at',
                ])
                ->latest()
                ->limit(100)
                ->get()
                ->map(fn (ProjectAuthUser $user) => [
                    ...$user->only(['uuid', 'email', 'name', 'email_verified_at', 'last_sign_in_at', 'last_sign_in_provider', 'disabled_at', 'created_at']),
                    'roles' => $user->roleList(),
                    'has_password' => $user->password !== null,
                    'sessions_count' => $user->tokens_count,
                    'providers' => $user->identities->pluck('provider')->unique()->values(),
                    'passkeys' => $user->passkeys->map(fn ($passkey) => $passkey->only(['uuid', 'name', 'backed_up', 'last_used_at', 'created_at'])),
                ]),
        ]);
    }

    /** Browser playground to try passkey sign-up / sign-in against this project. */
    public function passkeyTest(Request $request, ProjectContext $context, PasskeyService $passkeys): Response
    {
        $project = $context->current($request);
        $provider = $project->authProvider('passkey');

        return Inertia::render('dashboard/auth-passkey-test', [
            'serviceEnabled' => $project->isServiceEnabled('auth'),
            'passkeyEnabled' => $project->isAuthProviderEnabled('passkey'),
            'settings' => [
                'rp_id' => $provider->setting('rp_id'),
                'origins' => $provider->setting('origins') ?? [],
                'allow_signup' => (bool) $provider->setting('allow_signup'),
                'require_email_verification' => (bool) $provider->setting('require_email_verification'),
            ],
            'allowedOrigins' => $provider->setting('rp_id') ? $passkeys->allowedOrigins($project) : [],
            'debugCodes' => app()->isLocal(),
        ]);
    }

    public function updateProvider(Request $request, string $provider, ProjectContext $context): RedirectResponse
    {
        $project = $context->current($request);
        $definition = config("baas.auth_providers.{$provider}");
        abort_if($definition === null || ! $definition['available'], 404);

        $data = $request->validate([
            'enabled' => ['sometimes', 'boolean'],
            'settings' => ['sometimes', 'array'],
            'settings.require_email_verification' => ['sometimes', 'boolean'],
            'settings.password_min_length' => ['sometimes', 'integer', 'min:6', 'max:128'],
            'settings.client_id' => ['sometimes', 'nullable', 'string', 'max:500'],
            'client_secret' => ['sometimes', 'nullable', 'string', 'max:500'],
            // Passkeys
            'settings.rp_id' => ['sometimes', 'nullable', 'string', 'max:253', 'regex:/^(localhost|([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})$/i'],
            'settings.rp_name' => ['sometimes', 'nullable', 'string', 'max:80'],
            'settings.origins' => ['sometimes', 'array', 'max:10'],
            'settings.origins.*' => ['string', 'max:255', 'regex:/^https?:\/\/[^\/\s]+$/'],
            'settings.ios_app_ids' => ['sometimes', 'array', 'max:10'],
            'settings.ios_app_ids.*' => ['string', 'regex:/^[A-Z0-9]{10}\.[A-Za-z0-9.\-]+$/'],
            'settings.android_package' => ['sometimes', 'nullable', 'string', 'max:255', 'regex:/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/'],
            'settings.android_sha256' => ['sometimes', 'array', 'max:10'],
            'settings.android_sha256.*' => ['string', 'regex:/^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$/'],
            'settings.allow_signup' => ['sometimes', 'boolean'],
        ], [
            'settings.rp_id.regex' => 'Le domaine doit être un nom de domaine (ex. monapp.com) ou localhost.',
            'settings.origins.*.regex' => 'Chaque origine doit être de la forme https://domaine (sans chemin).',
            'settings.ios_app_ids.*.regex' => 'Un App ID iOS s’écrit TEAMID.bundle.id (Team ID de 10 caractères).',
            'settings.android_package.regex' => 'Nom de package Android invalide (ex. com.monapp.android).',
            'settings.android_sha256.*.regex' => 'Empreinte SHA-256 attendue au format AA:BB:… (32 octets).',
        ]);

        $model = $project->authProvider($provider);
        if (array_key_exists('enabled', $data)) {
            $model->enabled = $data['enabled'];
        }
        if (isset($data['settings'])) {
            $allowed = array_keys($definition['settings']);
            $settings = array_intersect_key($data['settings'], array_flip($allowed));
            if (isset($settings['rp_id'])) {
                $settings['rp_id'] = strtolower(trim($settings['rp_id']));
            }
            if (isset($settings['android_sha256'])) {
                $settings['android_sha256'] = array_values(array_unique(array_map('strtoupper', $settings['android_sha256'])));
            }
            $model->settings = [...($model->settings ?? []), ...$settings];
        }
        // An empty secret means "keep the one already saved".
        if (! empty($data['client_secret'])) {
            $model->secrets = ['client_secret' => $data['client_secret']];
        }

        if ($model->enabled && $provider === 'passkey' && ! $model->setting('rp_id')) {
            return back()->with('error', 'Renseignez le domaine des passkeys avant de les activer.');
        }

        if ($model->enabled && ($definition['oauth'] ?? false) && (! $model->setting('client_id') || empty($model->secrets['client_secret']))) {
            return back()->with('error', "Renseignez le client ID et le secret de « {$definition['label']} » avant de l’activer.");
        }

        $model->save();

        return back()->with('success', isset($data['settings'])
            ? "Paramètres « {$definition['label']} » enregistrés."
            : ($model->enabled ? "« {$definition['label']} » activé." : "« {$definition['label']} » désactivé."));
    }

    public function updateRedirectUrls(Request $request, ProjectContext $context, OAuthService $oauth): RedirectResponse
    {
        $data = $request->validate(['urls' => ['present', 'array', 'max:20'], 'urls.*' => ['string', 'max:1000']]);
        $urls = collect($data['urls'])->map(fn (string $url) => trim($url))->filter()->unique()->values();

        $invalid = $urls->first(fn (string $url) => $oauth->normalize($url) === null);
        if ($invalid !== null) {
            return back()->with('error', "URL de redirection invalide : {$invalid}");
        }

        $context->current($request)->forceFill(['auth_redirect_urls' => $urls->all()])->save();

        return back()->with('success', 'URLs de redirection enregistrées.');
    }

    /** Creates an end user from the console, like Firebase / Supabase "Add user". */
    public function storeUser(Request $request, ProjectContext $context): RedirectResponse
    {
        $project = $context->current($request);
        $minLength = (int) $project->authProvider('email_password')->setting('password_min_length');

        $data = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'name' => ['nullable', 'string', 'max:255'],
            'password' => ['nullable', 'string', "min:{$minLength}", 'max:255'],
            'email_verified' => ['boolean'],
            'roles' => ['array'],
            'roles.*' => ['string'],
        ], [
            'password.min' => "Le mot de passe doit contenir au moins {$minLength} caractères.",
        ]);

        $email = ProjectAuthUser::normalizeEmail($data['email']);
        if ($project->authUsers()->where('email', $email)->exists()) {
            return back()->withErrors(['email' => 'Un utilisateur existe déjà avec cette adresse.']);
        }

        DB::transaction(function () use ($project, $email, $data, $request): void {
            $user = $project->authUsers()->create([
                'email' => $email,
                'name' => $data['name'] ?? null,
                'password' => $data['password'] ?? null,
            ]);
            if ($request->boolean('email_verified', true)) {
                $user->forceFill(['email_verified_at' => now()])->save();
            }
            if ($request->has('roles')) {
                app(AuthRoleService::class)->assign($user, $data['roles']);
            }
        });

        return back()->with('success', "Utilisateur {$email} créé.");
    }

    public function revokeSessions(Request $request, string $user, ProjectContext $context): RedirectResponse
    {
        $authUser = $this->findUser($context->current($request), $user);
        $count = $authUser->tokens()->delete();

        return back()->with('success', "{$count} session(s) fermée(s) pour {$authUser->email}.");
    }

    /** Deletes the user with everything they created (files, documents). */
    public function destroyUser(Request $request, string $user, ProjectContext $context, AuthAccountService $accounts): RedirectResponse
    {
        $authUser = $this->findUser($context->current($request), $user);
        $deleted = $accounts->delete($authUser, requirePassword: false, withData: $request->boolean('with_data', true));

        return back()->with('success', "Utilisateur {$authUser->email} supprimé"
            .($deleted['files'] + $deleted['documents'] > 0 ? " avec {$deleted['files']} fichier(s) et {$deleted['documents']} document(s)." : '.'));
    }

    public function updateRoles(Request $request, ProjectContext $context, AuthRoleService $roles): RedirectResponse
    {
        $data = $request->validate([
            'roles' => ['present', 'array'],
            'roles.*' => ['string'],
            'default_roles' => ['present', 'array'],
            'default_roles.*' => ['string'],
        ]);
        $roles->define($context->current($request), $data['roles'], $data['default_roles']);

        return back()->with('success', 'Rôles enregistrés.');
    }

    public function updateUserRoles(Request $request, string $user, ProjectContext $context, AuthRoleService $roles): RedirectResponse
    {
        $data = $request->validate(['roles' => ['present', 'array'], 'roles.*' => ['string']]);
        $authUser = $roles->assign($this->findUser($context->current($request), $user), $data['roles']);

        return back()->with('success', $authUser->roleList() === []
            ? "{$authUser->email} n’a plus de rôle."
            : "Rôles de {$authUser->email} : ".implode(', ', $authUser->roleList()).'.');
    }

    public function toggleUser(Request $request, string $user, ProjectContext $context, AuthAccountService $accounts): RedirectResponse
    {
        $authUser = $this->findUser($context->current($request), $user);
        $authUser->disabled_at === null ? $accounts->disable($authUser) : $accounts->enable($authUser);

        return back()->with('success', $authUser->disabled_at !== null
            ? "{$authUser->email} est désactivé : connexion refusée, sessions fermées."
            : "{$authUser->email} est réactivé.");
    }

    /** Sends the password reset code, as if the user had asked for it. */
    public function sendPasswordReset(Request $request, string $user, ProjectContext $context, AuthPasswordService $passwords): RedirectResponse
    {
        $project = $context->current($request);
        $authUser = $this->findUser($project, $user);

        try {
            $passwords->forgotPassword($project, $authUser->email);
        } catch (RuntimeException $exception) {
            return back()->with('error', $exception->getMessage());
        }

        return back()->with('success', "Code de réinitialisation envoyé à {$authUser->email}.");
    }

    public function destroyPasskey(Request $request, string $passkey, ProjectContext $context): RedirectResponse
    {
        $model = $context->current($request)->authPasskeys()->where('uuid', $passkey)->firstOrFail();
        $model->delete();

        return back()->with('success', 'Passkey supprimée. L’utilisateur ne pourra plus l’utiliser.');
    }

    private function findUser(Project $project, string $uuid): ProjectAuthUser
    {
        return $project->authUsers()->where('uuid', $uuid)->firstOrFail();
    }
}
