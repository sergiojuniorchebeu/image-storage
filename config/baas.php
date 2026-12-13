<?php

return [
    'services' => [
        'storage' => 'Stockage de fichiers',
        'database' => 'Base de données SQLite',
        'auth' => 'Authentification par e-mail',
        'push' => 'Notifications push',
        'functions' => 'Fonctions serverless',
    ],

    /*
     * Realtime (GET /api/v1/db/{collection}/stream): each connection holds a
     * PHP worker for connection_seconds, then the client reconnects.
     */
    'realtime' => [
        'connection_seconds' => (int) env('BAAS_REALTIME_CONNECTION_SECONDS', 25),
        'poll_ms' => (int) env('BAAS_REALTIME_POLL_MS', 500),
        'retention_hours' => 24,
    ],

    /*
     * Functions: project code (TypeScript) run per request in an isolated
     * process. "auto" prefers Deno (network deny-list, per-secret env access)
     * and falls back to Node's permission model (no file, process or worker
     * access) outside production.
     */
    'functions' => [
        // Time zone of new projects; scheduled functions read cron in it.
        'default_timezone' => env('BAAS_DEFAULT_TIMEZONE', 'Europe/Paris'),
        'runtime' => env('BAAS_FUNCTIONS_RUNTIME', 'auto'),
        'deno' => env('BAAS_DENO_PATH', 'deno'),
        'node' => env('BAAS_NODE_PATH', 'node'),
        'path' => env('BAAS_FUNCTIONS_PATH', storage_path('app/private/functions')),
        'timeout' => (int) env('BAAS_FUNCTIONS_TIMEOUT', 10),
        'memory_mb' => (int) env('BAAS_FUNCTIONS_MEMORY_MB', 128),
        'max_code_bytes' => 200 * 1024,
        'max_body_bytes' => 1024 * 1024,
        'max_response_bytes' => 5 * 1024 * 1024,
        // One ctx.admin call (a file sent or read, in base64).
        'max_rpc_bytes' => 16 * 1024 * 1024,
        'rate_limit' => (int) env('BAAS_FUNCTIONS_RATE_LIMIT', 120),
        'max_per_project' => (int) env('BAAS_FUNCTIONS_MAX', 10),
        'max_secrets' => 50,
    ],

    /*
     * Sign-in methods a project can offer to its end users. `available: false`
     * entries are shown in the dashboard as "coming soon".
     */
    'auth_providers' => [
        'email_password' => [
            'label' => 'E-mail et mot de passe',
            'default_enabled' => true,
            'available' => true,
            'settings' => [
                'require_email_verification' => true,
                'password_min_length' => 8,
            ],
        ],
        'email_otp' => [
            'label' => 'Code par e-mail (OTP)',
            'default_enabled' => true,
            'available' => true,
            'settings' => [],
        ],
        'google' => [
            'label' => 'Google',
            'default_enabled' => false,
            'available' => true,
            'oauth' => true,
            'settings' => ['client_id' => null],
        ],
        'github' => [
            'label' => 'GitHub',
            'default_enabled' => false,
            'available' => true,
            'oauth' => true,
            'settings' => ['client_id' => null],
        ],
        'passkey' => [
            'label' => 'Passkeys',
            'default_enabled' => false,
            'available' => true,
            'settings' => [
                'rp_id' => null,            // domain the passkeys are bound to, e.g. monapp.com
                'rp_name' => null,          // shown by the OS; defaults to the project name
                'origins' => [],            // extra web origins, e.g. https://app.monapp.com
                'ios_app_ids' => [],        // TEAMID.com.monapp.ios
                'android_package' => null,  // com.monapp.android
                'android_sha256' => [],     // signing certificate fingerprints (AA:BB:…)
                'allow_signup' => true,     // create an account with a passkey only (no password)
                'require_email_verification' => true, // e-mailed code before the account exists
            ],
        ],
    ],

    // OAuth: state lifetime (browser round-trip) and one-time exchange code lifetime.
    'oauth_state_ttl_minutes' => 10,
    'passkey_challenge_ttl_minutes' => 5,
    'oauth_exchange_ttl_minutes' => 5,

    // End-user sessions: lifetime of an access token; renew with POST /auth/refresh.
    // Send end-user e-mails through the queue (needs `php artisan queue:work`).
    'auth_mail_queue' => (bool) env('BAAS_AUTH_MAIL_QUEUE', false),

    'auth_session_ttl_days' => (int) env('BAAS_AUTH_SESSION_TTL_DAYS', 30),

    // Anti brute-force on e-mailed codes, per project and per address.
    'auth_code_max_per_hour' => 5,
    'auth_code_max_per_day' => 20,
    'auth_code_max_failures_per_hour' => 10,

    'auth_code_ttl_minutes' => (int) env('BAAS_AUTH_CODE_TTL', 10),
    'auth_rate_limit' => (int) env('BAAS_AUTH_RATE_LIMIT', 20),

    'free_project_limit' => (int) env('BAAS_FREE_PROJECT_LIMIT', 1),
    'free_database_limit' => (int) env('BAAS_FREE_DATABASE_LIMIT', 1),
    'free_database_quota_bytes' => (int) env('BAAS_FREE_DATABASE_QUOTA_BYTES', 1024 * 1024),
    'database_path' => env('BAAS_DATABASE_PATH', storage_path('app/private/baas')),
    'database_rate_limit' => (int) env('BAAS_DATABASE_RATE_LIMIT', 120),
    'backup_path' => env('BAAS_BACKUP_PATH', storage_path('app/private/baas-backups')),
    'backup_retention_days' => (int) env('BAAS_BACKUP_RETENTION_DAYS', 7),
];
