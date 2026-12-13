<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $table->string('slug')->nullable()->unique()->after('name');
            $table->json('allowed_origins')->nullable()->after('storage_quota_bytes');
        });

        DB::table('projects')->orderBy('id')->get()->each(function (object $project): void {
            DB::table('projects')->where('id', $project->id)->update([
                'slug' => Str::slug($project->name).'-'.$project->id,
            ]);
        });

        Schema::table('project_databases', function (Blueprint $table) {
            $table->string('engine')->default('collections')->after('name');
        });
    }

    public function down(): void
    {
        Schema::table('project_databases', function (Blueprint $table) {
            $table->dropColumn('engine');
        });
        Schema::table('projects', function (Blueprint $table) {
            $table->dropUnique(['slug']);
            $table->dropColumn(['slug', 'allowed_origins']);
        });
    }
};
