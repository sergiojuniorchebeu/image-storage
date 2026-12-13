<?php

use App\Models\ProjectDocumentChange;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('baas:backup-databases')->dailyAt('02:15')->withoutOverlapping();
Schedule::command('baas:run-scheduled-functions')->everyMinute()->withoutOverlapping();

// Realtime keeps a day of changes for clients that reconnect.
Schedule::call(fn () => ProjectDocumentChange::query()
    ->where('created_at', '<', now()->subHours((int) config('baas.realtime.retention_hours')))
    ->delete())->hourly()->name('baas:prune-realtime');
