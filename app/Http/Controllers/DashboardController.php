<?php

namespace App\Http\Controllers;

use App\Services\ProjectContext;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function index(Request $request, ProjectContext $context): Response
    {
        $project = $context->current($request);

        return Inertia::render('dashboard', [
            'services' => $project->services()->get(['service', 'enabled_at', 'client_access', 'client_access_expires_at']),
            'publicKey' => $project->plainApiKey('public'),
            'usage' => [
                'storage_used_bytes' => $project->usedStorageBytes(),
                'storage_quota_bytes' => $project->storage_quota_bytes,
                'files_count' => $project->files()->count(),
                'databases_count' => $project->databases()->count(),
                'databases_limit' => config('baas.free_database_limit'),
                'auth_users_count' => $project->authUsers()->count(),
                'functions_count' => $project->functions()->count(),
                'secrets_count' => $project->secrets()->count(),
            ],
            'hasApiKeys' => $project->apiKeys()->whereNull('revoked_at')->exists(),
        ]);
    }
}
