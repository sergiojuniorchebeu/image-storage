<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Realtime: every document write, in order. The id is the cursor apps
        // resume from (Last-Event-ID); rows older than a day are pruned.
        Schema::create('project_document_changes', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->string('collection');
            $table->string('document_id');
            $table->string('type', 10); // created | updated | deleted
            $table->string('owner')->nullable();
            $table->json('document')->nullable(); // as apps see it; null when deleted
            $table->timestamp('created_at')->nullable();
            $table->index(['project_id', 'collection', 'id']);
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_document_changes');
    }
};
