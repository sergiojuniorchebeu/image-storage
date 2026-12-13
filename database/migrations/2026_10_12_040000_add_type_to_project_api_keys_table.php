<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('project_api_keys', function (Blueprint $table) {
            $table->string('type')->default('secret')->after('name');
            $table->index(['project_id', 'type', 'revoked_at']);
        });
    }

    public function down(): void
    {
        Schema::table('project_api_keys', function (Blueprint $table) {
            $table->dropIndex(['project_id', 'type', 'revoked_at']);
            $table->dropColumn('type');
        });
    }
};
