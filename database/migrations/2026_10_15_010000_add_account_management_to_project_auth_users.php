<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('project_auth_users', function (Blueprint $table): void {
            $table->timestamp('disabled_at')->nullable()->after('last_sign_in_provider');
            $table->string('pending_email')->nullable()->after('email');
        });
    }

    public function down(): void
    {
        Schema::table('project_auth_users', function (Blueprint $table): void {
            $table->dropColumn(['disabled_at', 'pending_email']);
        });
    }
};
