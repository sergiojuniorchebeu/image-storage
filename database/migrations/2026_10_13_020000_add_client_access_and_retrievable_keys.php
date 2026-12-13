<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Firebase-style rules for calls made from apps (public key + signed-in user):
        // test = everyone signed in, until expiry; owner = each user's own data; locked = server only.
        Schema::table('project_services', function (Blueprint $table) {
            $table->string('client_access')->default('test')->after('enabled_at');
            $table->timestamp('client_access_expires_at')->nullable()->after('client_access');
        });
        DB::table('project_services')->update(['client_access_expires_at' => now()->addDays(30)]);

        // Which end user uploaded a file (null: uploaded by a server or the console).
        Schema::table('files', function (Blueprint $table) {
            $table->foreignId('project_auth_user_id')->nullable()->after('project_id')->constrained()->nullOnDelete();
        });

        // Keys can be shown again in the console (encrypted with APP_KEY).
        Schema::table('project_api_keys', function (Blueprint $table) {
            $table->text('encrypted_key')->nullable()->after('key_hash');
        });
    }

    public function down(): void
    {
        Schema::table('project_api_keys', fn (Blueprint $table) => $table->dropColumn('encrypted_key'));
        Schema::table('files', fn (Blueprint $table) => $table->dropConstrainedForeignId('project_auth_user_id'));
        Schema::table('project_services', fn (Blueprint $table) => $table->dropColumn(['client_access', 'client_access_expires_at']));
    }
};
