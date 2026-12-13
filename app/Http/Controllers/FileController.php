<?php

namespace App\Http\Controllers;

use App\Exceptions\FileUploadException;
use App\Http\Requests\StoreFileRequest;
use App\Models\File;
use App\Services\FileUploadService;
use App\Services\ProjectContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class FileController extends Controller
{
    public function __construct(
        private readonly FileUploadService $uploadService,
        private readonly ProjectContext $projectContext,
    ) {}

    public function index(Request $request): Response
    {
        $project = $this->projectContext->current($request);

        return Inertia::render('dashboard/storage', [
            'enabled' => $project->isServiceEnabled('storage'),
            'access' => $project->service('storage')->accessForConsole(),
            'files' => $project->files()->latest()->get(),
            'usedBytes' => $project->usedStorageBytes(),
            'quotaBytes' => $project->storage_quota_bytes,
        ]);
    }

    public function store(StoreFileRequest $request): RedirectResponse
    {
        $project = $this->projectContext->current($request);
        if (! $project->isServiceEnabled('storage')) {
            return back()->with('error', 'Activez le service Stockage avant d’envoyer un fichier.');
        }

        try {
            $this->uploadService->store($request->user(), $project, $request->file('file'));
        } catch (FileUploadException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', 'Fichier envoyé avec succès.');
    }

    public function destroy(Request $request, File $file): RedirectResponse
    {
        Gate::authorize('delete', $file);

        $this->uploadService->delete($file);

        return back()->with('success', 'Fichier supprimé.');
    }
}
