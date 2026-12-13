<?php

namespace App\Services;

use App\Exceptions\FileUploadException;
use App\Models\File;
use App\Models\Project;
use App\Models\ProjectAuthUser;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

class FileUploadService
{
    public function store(User $user, Project $project, UploadedFile $uploadedFile, ?ProjectAuthUser $uploader = null): File
    {
        $mimeType = $uploadedFile->getMimeType() ?? $uploadedFile->getClientMimeType();
        $type = config("uploads.allowed_mimes.{$mimeType}");

        if ($type === null) {
            throw FileUploadException::unsupportedType($mimeType);
        }

        $maxKb = (int) config("uploads.max_{$type}_kb");
        $sizeBytes = $uploadedFile->getSize() ?: 0;

        if ($sizeBytes > $maxKb * 1024) {
            throw FileUploadException::fileTooLarge($type, $maxKb);
        }

        if ($project->user_id !== $user->id) {
            throw new \LogicException('Le projet ne correspond pas au propriétaire du fichier.');
        }

        if ($sizeBytes > $project->remainingStorageBytes()) {
            throw FileUploadException::quotaExceeded($project->remainingStorageBytes());
        }

        $disk = config('uploads.disk');
        $filename = Str::uuid()->toString().'.'.$uploadedFile->getClientOriginalExtension();
        $path = $uploadedFile->storeAs("uploads/{$project->uuid}", $filename, $disk);

        $file = new File([
            'original_name' => $uploadedFile->getClientOriginalName(),
            'path' => $path,
            'disk' => $disk,
            'mime_type' => $mimeType,
            'type' => $type,
            'size' => $sizeBytes,
            'project_auth_user_id' => $uploader?->id,
        ]);

        $file->user()->associate($user);
        $file->project()->associate($project);
        $file->save();

        return $file;
    }

    public function delete(File $file): void
    {
        $file->delete();
    }
}
