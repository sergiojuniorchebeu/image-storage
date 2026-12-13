<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Third-party keys a project's functions need (Stripe, OpenAI…), encrypted.
        Schema::create('project_secrets', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->text('value');
            $table->timestamps();
            $table->unique(['project_id', 'name']);
        });

        Schema::create('project_functions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->longText('code');
            $table->string('access')->default('key'); // key | user | public
            $table->unsignedSmallInteger('timeout')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamp('deployed_at')->nullable();
            $table->timestamps();
            $table->unique(['project_id', 'name']);
        });

        Schema::create('project_function_runs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_function_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('version');
            $table->string('method', 10);
            $table->unsignedSmallInteger('status');
            $table->unsignedInteger('duration_ms');
            $table->string('caller')->nullable();
            $table->text('error')->nullable();
            $table->text('logs')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['project_function_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_function_runs');
        Schema::dropIfExists('project_functions');
        Schema::dropIfExists('project_secrets');
    }
};
