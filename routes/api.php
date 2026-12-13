<?php

use App\Http\Controllers\Api\AdminController;
use App\Http\Controllers\Api\AuthAccountController;
use App\Http\Controllers\Api\AuthOAuthController;
use App\Http\Controllers\Api\AuthOtpController;
use App\Http\Controllers\Api\AuthPasskeyController;
use App\Http\Controllers\Api\AuthPasswordController;
use App\Http\Controllers\Api\AuthSessionController;
use App\Http\Controllers\Api\DatabaseController;
use App\Http\Controllers\Api\DocumentController;
use App\Http\Controllers\Api\DocumentStreamController;
use App\Http\Controllers\Api\FileController;
use App\Http\Controllers\Api\FunctionInvokeController;
use App\Http\Controllers\Api\FunctionManageController;
use App\Http\Controllers\Api\ProjectController;
use Illuminate\Support\Facades\Route;

// The project behind a key, and which of its services are switched on.
Route::get('v1/project', [ProjectController::class, 'show'])->middleware(['project.api-key:public', 'active', 'throttle:auth']);

Route::middleware(['project.access:storage', 'active', 'service:storage', 'throttle:uploads'])->prefix('v1')->group(function () {
    Route::get('files', [FileController::class, 'index']);
    Route::post('files', [FileController::class, 'store']);
    Route::delete('files/{file}', [FileController::class, 'destroy']);
});

// Firestore-like documents, usable from apps (public key + session) and servers (secret key).
Route::middleware(['project.access:database', 'active', 'service:database', 'throttle:database'])->prefix('v1/db')->group(function () {
    Route::get('{collection}/stream', DocumentStreamController::class);
    Route::get('{collection}/documents', [DocumentController::class, 'index']);
    Route::post('{collection}/documents', [DocumentController::class, 'store']);
    Route::get('{collection}/documents/{document}', [DocumentController::class, 'show']);
    Route::patch('{collection}/documents/{document}', [DocumentController::class, 'update']);
    Route::put('{collection}/documents/{document}', [DocumentController::class, 'replace']);
    Route::delete('{collection}/documents/{document}', [DocumentController::class, 'destroy']);
});

// Server-only administration (secret key): roles and seeds.
Route::middleware(['project.api-key', 'active', 'throttle:database'])->prefix('v1/admin')->group(function () {
    Route::put('users/{user}/roles', [AdminController::class, 'roles']);
    Route::post('seed', [AdminController::class, 'seed']);
});

// Functions and secrets from a terminal or a CI (cloudbase CLI), server key only.
Route::middleware(['project.api-key', 'active', 'throttle:database'])->prefix('v1/manage')->group(function () {
    Route::get('functions', [FunctionManageController::class, 'index']);
    Route::put('functions/{name}', [FunctionManageController::class, 'deploy']);
    Route::delete('functions/{name}', [FunctionManageController::class, 'destroy']);
    Route::get('functions/{name}/logs', [FunctionManageController::class, 'logs']);
    Route::get('secrets', [FunctionManageController::class, 'secrets']);
    Route::put('secrets/{name}', [FunctionManageController::class, 'setSecret']);
    Route::delete('secrets/{name}', [FunctionManageController::class, 'unsetSecret']);
});

// Full database management, secret key only (servers).
Route::middleware(['project.api-key', 'active', 'service:database', 'throttle:database'])->prefix('v1')->group(function () {
    Route::get('databases', [DatabaseController::class, 'index']);
    Route::post('databases', [DatabaseController::class, 'store']);
    Route::post('databases/{database}/collections', [DatabaseController::class, 'createCollection']);
    Route::get('databases/{database}/collections/{collection}/records', [DatabaseController::class, 'records']);
    Route::post('databases/{database}/collections/{collection}/records', [DatabaseController::class, 'insert']);
    Route::patch('databases/{database}/collections/{collection}/records/{record}', [DatabaseController::class, 'update']);
    Route::delete('databases/{database}/collections/{collection}/records/{record}', [DatabaseController::class, 'destroy']);
    Route::get('databases/{database}/tables/{table}/rows', [DatabaseController::class, 'tableRows']);
    Route::patch('databases/{database}/tables/{table}/rows/{record}', [DatabaseController::class, 'updateTableRow']);
    Route::delete('databases/{database}/tables/{table}/rows/{record}', [DatabaseController::class, 'destroyTableRow']);
});

Route::middleware(['project.api-key:public', 'active', 'service:auth', 'throttle:auth'])->prefix('v1/auth')->group(function () {
    Route::middleware('auth.provider:email_otp')->group(function () {
        Route::post('otp/request', [AuthOtpController::class, 'requestCode']);
        Route::post('otp/verify', [AuthOtpController::class, 'verifyCode']);
    });

    Route::middleware('auth.provider:email_password')->group(function () {
        Route::post('signup', [AuthPasswordController::class, 'signUp']);
        Route::post('login', [AuthPasswordController::class, 'signIn']);
        Route::post('email/verify', [AuthPasswordController::class, 'verifyEmail']);
        Route::post('email/resend', [AuthPasswordController::class, 'resendVerification']);
        Route::post('password/forgot', [AuthPasswordController::class, 'forgotPassword']);
        Route::post('password/reset', [AuthPasswordController::class, 'resetPassword']);
    });

    Route::middleware('auth.provider:passkey')->prefix('passkeys')->group(function () {
        Route::post('register/options', [AuthPasskeyController::class, 'registrationOptions']);
        Route::post('register', [AuthPasskeyController::class, 'register']);
        Route::post('signup/options', [AuthPasskeyController::class, 'signUpOptions']);
        Route::post('signup', [AuthPasskeyController::class, 'signUp']);
        Route::post('login/options', [AuthPasskeyController::class, 'loginOptions']);
        Route::post('login', [AuthPasskeyController::class, 'login']);
        Route::get('/', [AuthPasskeyController::class, 'index']);
        Route::delete('{passkey}', [AuthPasskeyController::class, 'destroy']);
    });

    Route::post('oauth/exchange', [AuthOAuthController::class, 'exchange']);
    Route::get('me', [AuthSessionController::class, 'me']);
    Route::patch('me', [AuthAccountController::class, 'update']);
    Route::delete('me', [AuthAccountController::class, 'destroy']);
    Route::post('password/change', [AuthAccountController::class, 'changePassword']);
    Route::post('email/change', [AuthAccountController::class, 'requestEmailChange']);
    Route::post('email/change/confirm', [AuthAccountController::class, 'confirmEmailChange']);
    Route::post('logout', [AuthSessionController::class, 'signOut']);
    Route::post('refresh', [AuthSessionController::class, 'refresh']);
});

// OAuth browser round-trip: the app opens /authorize (public key in the query),
// the provider comes back to /callback, a single URL shared by every project.
Route::prefix('v1/auth/oauth')->whereIn('provider', ['google', 'github'])->group(function () {
    Route::get('{provider}/authorize', [AuthOAuthController::class, 'authorize'])
        ->middleware(['project.api-key:public,query', 'active', 'throttle:auth']);
    Route::get('{provider}/callback', [AuthOAuthController::class, 'callback'])
        ->middleware('throttle:auth')
        ->name('api.auth.oauth.callback');
});

// Functions: with the project key (or a server key), and, for "public"
// functions only, a key-less webhook URL.
Route::prefix('v1')->group(function () {
    Route::any('functions/{name}/{path?}', [FunctionInvokeController::class, 'invoke'])->where('path', '.*');
    Route::any('hooks/{project}/{name}/{path?}', [FunctionInvokeController::class, 'hook'])->where('path', '.*');
});
