<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('projects', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('plan')->default('free');
            $table->unsignedBigInteger('storage_quota_bytes')->default(5 * 1024 * 1024);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->index(['user_id', 'created_at']);
        });

        Schema::create('project_api_keys', function (Blueprint $table) {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('key_prefix', 24);
            $table->string('key_hash', 64)->unique();
            $table->timestamp('last_used_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();

            $table->index(['project_id', 'revoked_at']);
        });

        Schema::table('files', function (Blueprint $table) {
            $table->foreignId('project_id')->nullable()->after('user_id')->constrained()->cascadeOnDelete();
            $table->index(['project_id', 'created_at']);
        });

        foreach (DB::table('users')->orderBy('id')->cursor() as $user) {
            $projectId = DB::table('projects')->insertGetId([
                'uuid' => (string) Str::uuid(),
                'user_id' => $user->id,
                'name' => 'Mon premier projet',
                'plan' => 'free',
                'storage_quota_bytes' => 5 * 1024 * 1024,
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            DB::table('files')->where('user_id', $user->id)->update(['project_id' => $projectId]);
        }
    }

    public function down(): void
    {
        Schema::table('files', function (Blueprint $table) {
            $table->dropIndex(['project_id', 'created_at']);
            $table->dropConstrainedForeignId('project_id');
        });

        Schema::dropIfExists('project_api_keys');
        Schema::dropIfExists('projects');
    }
};
