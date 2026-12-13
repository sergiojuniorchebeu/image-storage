<?php

namespace App\Services;

use App\Models\Project;
use App\Models\User;
use Illuminate\Http\Request;

class ProjectContext
{
    public function current(Request $request): ?Project
    {
        /** @var User $user */
        $user = $request->user();
        $projectId = $request->session()->get('cloudbase.current_project_id') ?? $user->last_project_id;

        if ($projectId !== null) {
            $project = $user->projects()->find($projectId);

            if ($project !== null) {
                return $project;
            }
        }

        return $user->projects()->oldest('id')->first();
    }

    public function select(Request $request, Project $project): void
    {
        abort_unless($project->user_id === $request->user()->id, 404);

        $request->session()->put('cloudbase.current_project_id', $project->id);
        $request->user()->forceFill(['last_project_id' => $project->id])->save();
    }
}
