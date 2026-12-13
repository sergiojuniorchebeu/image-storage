<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // WebAuthn credentials. Only public keys are stored: biometrics never leave the device.
        Schema::create('project_auth_passkeys', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('project_auth_user_id')->constrained()->cascadeOnDelete();
            $table->string('credential_id', 1024);
            $table->string('name')->nullable();
            $table->text('record');
            $table->json('transports')->nullable();
            $table->string('aaguid', 36)->nullable();
            $table->boolean('backed_up')->default(false);
            $table->timestamp('last_used_at')->nullable();
            $table->timestamps();
            $table->index(['project_id', 'credential_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_auth_passkeys');
    }
};
