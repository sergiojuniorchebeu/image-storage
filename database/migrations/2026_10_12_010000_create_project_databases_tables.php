<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_databases', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->unsignedBigInteger('quota_bytes')->default(1024 * 1024);
            $table->unsignedBigInteger('used_bytes')->default(0);
            $table->timestamps();
            $table->unique(['project_id', 'name']);
        });

        Schema::create('project_database_collections', function (Blueprint $table) {
            $table->id();
            $table->foreignId('project_database_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('slug');
            $table->timestamps();
            $table->unique(['project_database_id', 'slug']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_database_collections');
        Schema::dropIfExists('project_databases');
    }
};
