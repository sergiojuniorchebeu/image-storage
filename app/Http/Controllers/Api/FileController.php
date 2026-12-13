<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\FileUploadException;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreFileRequest;
use App\Models\File;
use App\Models\Project;
use App\Services\ClientAccess;
use App\Services\FileUploadService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Storage API, for servers (secret key) and apps (project key, plus the user's
 * session once signed in), subject to the project's security rules.
 */
class FileController extends Controller
{
    public function __construct(
        private readonly FileUploadService $uploadService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        [$project, $access] = $this->context($request);

        $files = $project->files()
            ->with('author:id,uuid')
            ->when($access->ownerOnly(), fn ($query) => $query->where('project_auth_user_id', $access->user->id ?? 0))
            ->latest()
            ->get();

        return response()->json(['data' => $access->readable($files->all(), null, $this->resource(...))]);
    }

    public function store(StoreFileRequest $request): JsonResponse
    {
        [$project, $access] = $this->context($request);
        $upload = $request->file('file');
        $access->authorize('create', request: ['name' => $upload->getClientOriginalName(), 'size' => $upload->getSize(), 'type' => $upload->getMimeType()]);

        try {
            $file = $this->uploadService->store($project->user, $project, $request->file('file'), $access->user);
        } catch (FileUploadException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json(['data' => $file], 201);
    }

    public function destroy(Request $request, File $file): JsonResponse
    {
        [$project, $access] = $this->context($request);

        $foreign = $file->project_id !== $project->id
            || ($access->ownerOnly() && $file->project_auth_user_id !== $access->user?->id);
        abort_if($foreign, 404);
        $access->authorize('delete', resource: $this->resource($file));

        $this->uploadService->delete($file);

        return response()->json(status: 204);
    }

    /**
     * What rules see as `resource`.
     *
     * @return array<string, mixed>
     */
    private function resource(File $file): array
    {
        return ['id' => $file->id, 'owner' => $file->author?->uuid, 'name' => $file->original_name, 'size' => $file->size, 'type' => $file->mime_type];
    }

    /** @return array{0: Project, 1: ClientAccess} */
    private function context(Request $request): array
    {
        return [$request->attributes->get('project'), $request->attributes->get('access') ?? ClientAccess::server()];
    }
}
