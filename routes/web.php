<?php

use App\Http\Controllers\Admin\FileController as AdminFileController;
use App\Http\Controllers\Admin\UserController as AdminUserController;
use App\Http\Controllers\Auth\ApiTokenController;
use App\Http\Controllers\Auth\AuthenticatedSessionController;
use App\Http\Controllers\Auth\RegisteredUserController;
use App\Http\Controllers\DashboardAuthController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DashboardDatabaseController;
use App\Http\Controllers\DashboardFunctionController;
use App\Http\Controllers\DashboardSeedController;
use App\Http\Controllers\FileController;
use App\Http\Controllers\ProjectController;
use App\Http\Controllers\ProjectServiceController;
use App\Http\Controllers\WellKnownController;
use Illuminate\Support\Facades\Route;

Route::inertia('/', 'welcome')->name('home');
Route::inertia('/docs', 'docs')->name('docs');

// Passkey association files, for projects whose passkey domain is this server.
Route::get('.well-known/apple-app-site-association', [WellKnownController::class, 'apple']);
Route::get('.well-known/assetlinks.json', [WellKnownController::class, 'android']);

Route::middleware('guest')->group(function () {
    Route::get('register', [RegisteredUserController::class, 'create'])->name('register');
    Route::post('register', [RegisteredUserController::class, 'store']);

    Route::get('login', [AuthenticatedSessionController::class, 'create'])->name('login');
    Route::post('login', [AuthenticatedSessionController::class, 'store']);
});

Route::middleware(['auth', 'active'])->group(function () {
    Route::post('logout', [AuthenticatedSessionController::class, 'destroy'])->name('logout');
    Route::get('projects', [ProjectController::class, 'projects'])->name('projects.index');
    Route::post('dashboard/projects', [ProjectController::class, 'store'])->name('projects.store');

    Route::middleware('project.ready')->group(function () {
        Route::get('dashboard', [DashboardController::class, 'index'])->name('dashboard');
        Route::get('dashboard/storage', [FileController::class, 'index'])->name('dashboard.storage');
        Route::get('dashboard/api-keys', [ApiTokenController::class, 'index'])->name('dashboard.api-keys');
        Route::get('dashboard/databases', [DashboardDatabaseController::class, 'index'])->name('dashboard.databases');
        Route::post('dashboard/databases', [DashboardDatabaseController::class, 'store'])->name('dashboard.databases.store');
        Route::post('dashboard/databases/{database}/query', [DashboardDatabaseController::class, 'query'])->name('dashboard.databases.query');
        Route::post('dashboard/databases/{database}/seed', [DashboardDatabaseController::class, 'seed'])->name('dashboard.databases.seed');
        Route::post('dashboard/databases/{database}/migrations', [DashboardDatabaseController::class, 'migration'])->name('dashboard.databases.migrations.store');
        Route::get('dashboard/databases/{database}/tables/{table}/rows', [DashboardDatabaseController::class, 'rows'])->name('dashboard.databases.tables.rows');
        Route::get('dashboard/databases/{database}/collections/{collection}/documents', [DashboardDatabaseController::class, 'documents'])->name('dashboard.databases.collections.documents');
        Route::patch('dashboard/databases/{database}/tables/{table}/rows/{record}', [DashboardDatabaseController::class, 'updateRow'])->name('dashboard.databases.tables.rows.update');
        Route::delete('dashboard/databases/{database}/tables/{table}/rows/{record}', [DashboardDatabaseController::class, 'destroyRow'])->name('dashboard.databases.tables.rows.destroy');
        Route::get('dashboard/databases/{database}/download', [DashboardDatabaseController::class, 'download'])->name('dashboard.databases.download');
        Route::post('dashboard/databases/{database}/restore', [DashboardDatabaseController::class, 'restore'])->name('dashboard.databases.restore');
        Route::post('dashboard/databases/{database}/collections', [DashboardDatabaseController::class, 'storeCollection'])->name('dashboard.databases.collections.store');
        Route::post('dashboard/databases/{database}/collections/{collection}/documents', [DashboardDatabaseController::class, 'storeDocument'])->name('dashboard.databases.collections.documents.store');
        Route::patch('dashboard/databases/{database}/collections/{collection}/documents/{record}', [DashboardDatabaseController::class, 'updateDocument'])->name('dashboard.databases.collections.documents.update');
        Route::delete('dashboard/databases/{database}/collections/{collection}/documents/{record}', [DashboardDatabaseController::class, 'destroyDocument'])->name('dashboard.databases.collections.documents.destroy');
        Route::get('dashboard/auth', [DashboardAuthController::class, 'index'])->name('dashboard.auth');
        Route::get('dashboard/auth/passkeys/test', [DashboardAuthController::class, 'passkeyTest'])->name('dashboard.auth.passkeys.test');
        Route::patch('dashboard/auth/providers/{provider}', [DashboardAuthController::class, 'updateProvider'])->name('dashboard.auth.providers.update');
        Route::put('dashboard/auth/redirect-urls', [DashboardAuthController::class, 'updateRedirectUrls'])->name('dashboard.auth.redirect-urls.update');
        Route::post('dashboard/auth/users', [DashboardAuthController::class, 'storeUser'])->name('dashboard.auth.users.store');
        Route::post('dashboard/auth/users/{user}/revoke', [DashboardAuthController::class, 'revokeSessions'])->name('dashboard.auth.users.revoke');
        Route::delete('dashboard/auth/users/{user}', [DashboardAuthController::class, 'destroyUser'])->name('dashboard.auth.users.destroy');
        Route::get('dashboard/functions', [DashboardFunctionController::class, 'index'])->name('dashboard.functions');
        Route::post('dashboard/functions', [DashboardFunctionController::class, 'store'])->name('dashboard.functions.store');
        Route::post('dashboard/functions/{function}/test', [DashboardFunctionController::class, 'test'])->whereNumber('function')->name('dashboard.functions.test');
        Route::delete('dashboard/functions/{function}', [DashboardFunctionController::class, 'destroy'])->whereNumber('function')->name('dashboard.functions.destroy');
        Route::put('dashboard/functions/secrets', [DashboardFunctionController::class, 'storeSecret'])->name('dashboard.functions.secrets.store');
        Route::delete('dashboard/functions/secrets/{name}', [DashboardFunctionController::class, 'destroySecret'])->name('dashboard.functions.secrets.destroy');
        Route::get('dashboard/seeds', [DashboardSeedController::class, 'index'])->name('dashboard.seeds');
        Route::post('dashboard/seeds', [DashboardSeedController::class, 'store'])->name('dashboard.seeds.store');
        Route::get('dashboard/seeds/export', [DashboardSeedController::class, 'export'])->name('dashboard.seeds.export');
        Route::post('dashboard/seeds/{seed}/run', [DashboardSeedController::class, 'run'])->whereNumber('seed')->name('dashboard.seeds.run');
        Route::post('dashboard/seeds/{seed}/reset', [DashboardSeedController::class, 'reset'])->whereNumber('seed')->name('dashboard.seeds.reset');
        Route::delete('dashboard/seeds/{seed}', [DashboardSeedController::class, 'destroy'])->whereNumber('seed')->name('dashboard.seeds.destroy');
        Route::put('dashboard/auth/roles', [DashboardAuthController::class, 'updateRoles'])->name('dashboard.auth.roles.update');
        Route::put('dashboard/auth/users/{user}/roles', [DashboardAuthController::class, 'updateUserRoles'])->name('dashboard.auth.users.roles');
        Route::post('dashboard/auth/users/{user}/toggle', [DashboardAuthController::class, 'toggleUser'])->name('dashboard.auth.users.toggle');
        Route::post('dashboard/auth/users/{user}/password-reset', [DashboardAuthController::class, 'sendPasswordReset'])->name('dashboard.auth.users.password-reset');
        Route::delete('dashboard/auth/passkeys/{passkey}', [DashboardAuthController::class, 'destroyPasskey'])->name('dashboard.auth.passkeys.destroy');
        Route::get('dashboard/project', [ProjectController::class, 'index'])->name('dashboard.project');
        Route::patch('dashboard/projects/{project}/select', [ProjectController::class, 'select'])->name('projects.select');
        Route::patch('dashboard/projects/{project}', [ProjectController::class, 'update'])->name('projects.update');
        Route::post('dashboard/files', [FileController::class, 'store'])->name('files.store');
        Route::delete('dashboard/files/{file}', [FileController::class, 'destroy'])->name('files.destroy');
        Route::post('dashboard/token', [ApiTokenController::class, 'store'])->name('token.store');
        Route::post('dashboard/api-keys/reveal', [ApiTokenController::class, 'reveal'])->name('dashboard.api-keys.reveal');
        Route::post('dashboard/api-keys/server', [ApiTokenController::class, 'storeServerKey'])->name('dashboard.api-keys.server.store');
        Route::delete('dashboard/api-keys/server/{key}', [ApiTokenController::class, 'revokeServerKey'])->whereNumber('key')->name('dashboard.api-keys.server.revoke');
        Route::patch('dashboard/services/{service}', [ProjectServiceController::class, 'update'])->name('services.update');
        Route::patch('dashboard/services/{service}/access', [ProjectServiceController::class, 'updateAccess'])->name('services.access.update');

        Route::middleware('admin')->prefix('admin')->name('admin.')->group(function () {
            Route::get('/', [AdminUserController::class, 'index'])->name('index');
            Route::patch('users/{user}', [AdminUserController::class, 'update'])->name('users.update');
            Route::post('users/{user}/revoke-token', [AdminUserController::class, 'revokeToken'])->name('users.revoke-token');
            Route::post('users/{user}/toggle-suspend', [AdminUserController::class, 'toggleSuspend'])->name('users.toggle-suspend');
            Route::delete('files/{file}', [AdminFileController::class, 'destroy'])->name('files.destroy');
        });
    });
});
