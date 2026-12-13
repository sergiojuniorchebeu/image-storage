<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_auth_users', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->string('email');
            $table->string('name')->nullable();
            $table->timestamp('email_verified_at')->nullable();
            $table->timestamps();
            $table->unique(['project_id', 'email']);
        });

        Schema::create('auth_otp_codes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->string('email');
            $table->string('code_hash');
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->timestamp('expires_at');
            $table->timestamp('consumed_at')->nullable();
            $table->index(['project_id', 'email', 'consumed_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('auth_otp_codes');
        Schema::dropIfExists('project_auth_users');
    }
};
