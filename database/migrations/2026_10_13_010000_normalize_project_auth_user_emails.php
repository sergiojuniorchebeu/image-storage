<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Lowercases end-user e-mails. Accounts whose lowercase address already
 * exists in the same project are left untouched and logged, to be merged
 * by hand rather than silently.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('project_auth_users')->orderBy('id')->each(function (object $user): void {
            $normalized = mb_strtolower(trim($user->email));
            if ($normalized === $user->email) {
                return;
            }

            $conflict = DB::table('project_auth_users')
                ->where('project_id', $user->project_id)
                ->where('id', '!=', $user->id)
                ->whereRaw('lower(email) = ?', [$normalized])
                ->exists();

            if ($conflict) {
                Log::warning('Doublon d’e-mail utilisateur Auth non fusionné', ['id' => $user->id, 'project_id' => $user->project_id, 'email' => $normalized]);

                return;
            }

            DB::table('project_auth_users')->where('id', $user->id)->update(['email' => $normalized]);
        });

        DB::table('auth_otp_codes')->update(['email' => DB::raw('lower(email)')]);
    }

    public function down(): void
    {
        // Not reversible: original casing is not kept.
    }
};
