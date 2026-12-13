<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('project_auth_users', function (Blueprint $table) {
            $table->string('password')->nullable()->after('name');
            $table->timestamp('last_sign_in_at')->nullable()->after('email_verified_at');
            $table->string('last_sign_in_provider')->nullable()->after('last_sign_in_at');
        });

        // One code table for every e-mailed code: login OTP, e-mail verification, password reset.
        Schema::table('auth_otp_codes', function (Blueprint $table) {
            $table->string('purpose')->default('login')->after('email');
            $table->index(['project_id', 'email', 'purpose', 'consumed_at']);
        });

        Schema::create('project_auth_providers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->string('provider');
            $table->boolean('enabled')->default(false);
            $table->json('settings')->nullable();
            // OAuth client secrets etc. (stage 2), encrypted with the app key.
            $table->text('secrets')->nullable();
            $table->timestamps();
            $table->unique(['project_id', 'provider']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_auth_providers');

        Schema::table('auth_otp_codes', function (Blueprint $table) {
            $table->dropIndex(['project_id', 'email', 'purpose', 'consumed_at']);
            $table->dropColumn('purpose');
        });

        Schema::table('project_auth_users', function (Blueprint $table) {
            $table->dropColumn(['password', 'last_sign_in_at', 'last_sign_in_provider']);
        });
    }
};
