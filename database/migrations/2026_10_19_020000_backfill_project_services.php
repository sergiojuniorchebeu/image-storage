<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Projects created before a service existed get its (disabled) row. */
return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('projects')->pluck('id') as $projectId) {
            $existing = DB::table('project_services')->where('project_id', $projectId)->pluck('service')->all();

            foreach (array_diff(array_keys(config('baas.services')), $existing) as $service) {
                DB::table('project_services')->insert(['project_id' => $projectId, 'service' => $service]);
            }
        }
    }

    public function down(): void
    {
        // The rows are harmless: nothing to undo.
    }
};
