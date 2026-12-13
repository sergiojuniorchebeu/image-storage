<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('project_api_keys', function (Blueprint $table): void {
            // Named server keys, created one by one: the default pair stays
            // what "Régénérer" replaces.
            $table->boolean('named')->default(false)->after('type');
            // null: full access; else a list of ApiKeyScopes::SCOPES.
            $table->json('scopes')->nullable()->after('named');
        });

        Schema::create('project_api_key_logs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_api_key_id')->constrained()->cascadeOnDelete();
            $table->string('method', 10);
            $table->string('path', 255);
            $table->unsignedSmallInteger('status');
            $table->string('ip', 45)->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['project_api_key_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_api_key_logs');
        Schema::table('project_api_keys', function (Blueprint $table): void {
            $table->dropColumn(['named', 'scopes']);
        });
    }
};
