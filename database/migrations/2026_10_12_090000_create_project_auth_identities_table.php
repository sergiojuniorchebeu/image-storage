<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // External accounts (Google, GitHub…) linked to an end user.
        Schema::create('project_auth_identities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('project_auth_user_id')->constrained()->cascadeOnDelete();
            $table->string('provider');
            $table->string('provider_user_id');
            $table->string('email')->nullable();
            $table->string('avatar_url', 1000)->nullable();
            $table->timestamp('last_used_at')->nullable();
            $table->timestamps();
            $table->unique(['project_id', 'provider', 'provider_user_id']);
        });

        // Where OAuth may send users back: deep links (myapp://callback) or web URLs.
        Schema::table('projects', function (Blueprint $table) {
            $table->json('auth_redirect_urls')->nullable()->after('allowed_origins');
        });
    }

    public function down(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $table->dropColumn('auth_redirect_urls');
        });

        Schema::dropIfExists('project_auth_identities');
    }
};
