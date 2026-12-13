<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('projects', function (Blueprint $table): void {
            // Roles the project defines, and those given to every new user.
            $table->json('auth_roles')->nullable();
            $table->json('auth_default_roles')->nullable();
        });

        Schema::table('project_auth_users', function (Blueprint $table): void {
            $table->json('roles')->nullable()->after('name');
        });

        Schema::create('project_seeds', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->longText('content');
            $table->timestamp('last_run_at')->nullable();
            $table->json('last_result')->nullable();
            $table->timestamps();
            $table->unique(['project_id', 'name']);
        });

        // What each seed created, so "reset" removes exactly that and nothing else.
        Schema::create('project_seed_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_seed_id')->constrained()->cascadeOnDelete();
            $table->string('kind'); // user | document
            $table->string('collection')->nullable();
            $table->string('item_id');
            $table->timestamps();
            $table->index(['project_seed_id', 'kind']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_seed_items');
        Schema::dropIfExists('project_seeds');
        Schema::table('project_auth_users', fn (Blueprint $table) => $table->dropColumn('roles'));
        Schema::table('projects', fn (Blueprint $table) => $table->dropColumn(['auth_roles', 'auth_default_roles']));
    }
};
