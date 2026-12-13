<?php

use App\Models\ProjectDatabase;
use App\Services\ProjectDatabaseService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\File;

/**
 * Activating Database used to create a "Base principale" (Collections) on its
 * own, which took the free plan's only slot and hid the SQL / Collections
 * choice. Bases created that way and never used are removed, so the choice
 * comes back; any base holding a collection is kept.
 */
return new class extends Migration
{
    public function up(): void
    {
        $service = app(ProjectDatabaseService::class);

        ProjectDatabase::query()
            ->with('project')
            ->where('name', 'Base principale')
            ->where('engine', 'collections')
            ->whereDoesntHave('collections')
            ->get()
            ->each(function (ProjectDatabase $database) use ($service): void {
                File::delete($service->databasePath($database));
                $database->delete();
            });
    }

    public function down(): void
    {
        // Nothing to restore: the removed bases were empty.
    }
};
