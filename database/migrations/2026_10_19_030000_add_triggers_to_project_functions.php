<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('project_functions', function (Blueprint $table): void {
            // null: called over HTTP; otherwise the event that runs it (db.created…).
            $table->string('trigger')->nullable()->after('access');
            // Collection a db.* trigger listens to (null: every collection).
            $table->string('trigger_filter')->nullable()->after('trigger');
            $table->index(['project_id', 'trigger']);
        });
    }

    public function down(): void
    {
        Schema::table('project_functions', function (Blueprint $table): void {
            $table->dropIndex(['project_id', 'trigger']);
            $table->dropColumn(['trigger', 'trigger_filter']);
        });
    }
};
