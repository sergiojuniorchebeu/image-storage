<?php

namespace App\Http\Controllers;

use App\Services\ClientAccess;
use App\Services\ProjectContext;
use App\Services\Rules\ServiceRules;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ProjectServiceController extends Controller
{
    /** Switching a service on is all it takes to use it. */
    public function update(Request $request, string $service, ProjectContext $context): RedirectResponse
    {
        $project = $context->current($request);
        abort_unless(in_array($service, array_keys(config('baas.services')), true), 404);

        $enabled = $request->boolean('enabled');
        $row = $project->service($service);
        $row->enabled_at = $enabled ? now() : null;

        // First activation: open "test mode" for 30 days, as Firebase does.
        if ($enabled && $row->client_access === ClientAccess::TEST && ($row->client_access_expires_at === null || $row->client_access_expires_at->isPast())) {
            $row->client_access_expires_at = now()->addDays(ClientAccess::TEST_DAYS);
        }
        $row->save();

        return back()->with('success', $enabled ? 'Service activé : il est prêt à être utilisé.' : 'Service désactivé.');
    }

    /** Security rules for calls coming from apps (project key + optional session). */
    public function updateAccess(Request $request, string $service, ProjectContext $context): RedirectResponse
    {
        abort_unless(in_array($service, ['storage', 'database'], true), 404);
        $data = $request->validate([
            'mode' => ['required', Rule::in(ClientAccess::MODES)],
            'rules' => ['required_if:mode,custom', 'nullable', 'string', 'max:20000'],
        ]);

        $rules = null;
        if ($data['mode'] === ClientAccess::CUSTOM) {
            $rules = json_decode($data['rules'], true);
            $errors = json_last_error() === JSON_ERROR_NONE
                ? ServiceRules::validate($service, $rules)
                : ['JSON invalide : '.json_last_error_msg().'.'];

            if ($errors !== []) {
                return back()->withErrors(['rules' => implode("\n", $errors)]);
            }
        }

        $row = $context->current($request)->service($service);
        $row->forceFill([
            'client_access' => $data['mode'],
            'client_access_expires_at' => $data['mode'] === ClientAccess::TEST ? now()->addDays(ClientAccess::TEST_DAYS) : null,
            // Kept when switching to a preset, so the editor finds them again.
            'client_rules' => $rules ?? $row->client_rules,
        ])->save();

        return back()->with('success', match ($data['mode']) {
            ClientAccess::TEST => 'Mode test actif pour 30 jours.',
            ClientAccess::OWNER => 'Règles enregistrées : chaque utilisateur accède uniquement à ses données.',
            ClientAccess::CUSTOM => 'Règles publiées : elles s’appliquent immédiatement.',
            default => 'Règles enregistrées : accès réservé aux serveurs (clé secrète).',
        });
    }
}
