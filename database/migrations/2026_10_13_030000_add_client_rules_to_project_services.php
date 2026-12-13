<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('project_services', function (Blueprint $table): void {
            $table->json('client_rules')->nullable()->after('client_access_expires_at');
        });
    }

    public function down(): void
    {
        Schema::table('project_services', function (Blueprint $table): void {
            $table->dropColumn('client_rules');
        });
    }
};
