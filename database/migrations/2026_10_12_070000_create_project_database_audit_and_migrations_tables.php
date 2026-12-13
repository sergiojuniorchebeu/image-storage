<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_database_migrations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('project_database_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('checksum', 64);
            $table->timestamp('executed_at');
            $table->timestamps();
            $table->unique(['project_database_id', 'name']);
        });

        Schema::create('project_database_activities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('project_database_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('action');
            $table->json('context')->nullable();
            $table->timestamps();
            $table->index(['project_database_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_database_activities');
        Schema::dropIfExists('project_database_migrations');
    }
};
