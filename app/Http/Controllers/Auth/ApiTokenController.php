<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\ProjectApiKey;
use App\Services\ApiKeyScopes;
use App\Services\ProjectContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class ApiTokenController extends Controller
{
    public function index(Request $request, ProjectContext $context): Response
    {
        $project = $context->current($request);

        return Inertia::render('dashboard/api-keys', [
            'keys' => $project->apiKeys()
                ->where('named', false)
                ->latest()
                ->limit(20)
                ->get(['id', 'name', 'type', 'key_prefix', 'last_used_at', 'revoked_at', 'created_at']),
            // The public key is meant to ship in apps: always shown, like Firebase's config.
            'publicKey' => $project->plainApiKey('public'),
            'secretRetrievable' => $project->plainApiKey('secret') !== null,
            'serverKeys' => $project->apiKeys()
                ->where('named', true)
                ->where(fn ($query) => $query->whereNull('revoked_at')->orWhere('revoked_at', '>', now()->subDays(30)))
                ->latest('id')
                ->get()
                ->map(fn (ProjectApiKey $key) => [
                    ...$key->only(['id', 'name', 'key_prefix', 'scopes', 'last_used_at', 'expires_at', 'revoked_at', 'created_at']),
                    'logs' => $key->logs()->latest('id')->limit(25)->get(['id', 'method', 'path', 'status', 'ip', 'created_at']),
                    'calls_today' => $key->logs()->where('created_at', '>=', now()->startOfDay())->count(),
                ]),
            'scopes' => ApiKeyScopes::SCOPES,
        ]);
    }

    /** Shows the secret key once more (flashed, never kept in the page). */
    public function reveal(Request $request, ProjectContext $context): RedirectResponse
    {
        $secret = $context->current($request)->plainApiKey('secret');

        return $secret === null
            ? back()->with('error', 'Cette clé a été créée avant le stockage chiffré : régénérez les clés pour pouvoir l’afficher.')
            : back()->with('revealed_secret', $secret);
    }

    /** A named server key, for one back-end or one script, with only the rights it needs. */
    public function storeServerKey(Request $request, ProjectContext $context): RedirectResponse
    {
        $project = $context->current($request);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'full_access' => ['boolean'],
            'scopes' => ['array'],
            'scopes.*' => ['string'],
            'expires_in_days' => ['nullable', 'integer', 'in:7,30,90,365'],
        ]);

        $scopes = $request->boolean('full_access') ? null : ApiKeyScopes::clean($data['scopes'] ?? []);
        if ($scopes === []) {
            return back()->withErrors(['scopes' => 'Choisissez au moins un droit, ou l’accès complet.']);
        }
        if ($project->apiKeys()->where('named', true)->whereNull('revoked_at')->count() >= 20) {
            return back()->withErrors(['name' => 'Au plus 20 clés serveur actives par projet.']);
        }

        $plain = $project->createServerKey(
            trim($data['name']),
            $scopes,
            isset($data['expires_in_days']) ? now()->addDays((int) $data['expires_in_days']) : null,
        );

        return back()->with([
            'success' => 'Clé « '.trim($data['name']).' » créée. Copiez-la maintenant : elle ne sera plus affichée.',
            'new_server_key' => $plain,
        ]);
    }

    public function revokeServerKey(Request $request, int $key, ProjectContext $context): RedirectResponse
    {
        $model = $context->current($request)->apiKeys()->where('named', true)->findOrFail($key);
        $model->forceFill(['revoked_at' => $model->revoked_at ?? now()])->save();

        return back()->with('success', "Clé « {$model->name} » révoquée.");
    }

    public function store(Request $request, ProjectContext $context): RedirectResponse
    {
        $project = $context->current($request);
        $secretKey = $project->issueApiKey('secret', 'Default secret key');
        $publicKey = $project->issueApiKey('public', 'Default public key');

        return back()->with([
            'success' => 'Nouvelles clés générées. Copiez-les maintenant : elles ne seront plus affichées.',
            'api_token' => $secretKey,
            'public_api_key' => $publicKey,
        ]);
    }
}
