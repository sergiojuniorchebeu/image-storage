<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('project_services')) {
            Schema::create('project_services', function (Blueprint $table) {
                $table->id();
                $table->foreignId('project_id')->constrained()->cascadeOnDelete();
                $table->string('service');
                $table->timestamp('enabled_at')->nullable();
                $table->unique(['project_id', 'service']);
            });
        }

        foreach (DB::table('projects')->pluck('id') as $projectId) {
            foreach (['storage', 'database', 'auth', 'push'] as $service) {
                DB::table('project_services')->insertOrIgnore([
                    'project_id' => $projectId,
                    'service' => $service,
                    'enabled_at' => null,
                ]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('project_services');
    }
};
