<?php

namespace App\Services\Functions;

use App\Jobs\RunTriggeredFunction;
use App\Models\ProjectFunction;
use Cron\CronExpression;
use DateTimeInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

/**
 * Scheduled functions (Firebase's onSchedule, Supabase's pg_cron): a cron
 * expression, read in the project's time zone (daylight saving included),
 * checked every minute by the Laravel scheduler.
 */
class FunctionScheduler
{
    /** "@daily", "@hourly"… are accepted too. */
    public static function normalize(string $expression): ?string
    {
        $expression = preg_replace('/\s+/', ' ', trim($expression)) ?? '';

        return $expression !== '' && CronExpression::isValidExpression($expression) ? $expression : null;
    }

    /** Next run, in the given time zone. */
    public static function nextRun(string $expression, string $timezone, ?DateTimeInterface $after = null): ?Carbon
    {
        if (self::normalize($expression) === null) {
            return null;
        }

        return Carbon::instance((new CronExpression($expression))->getNextRunDate($after ?? now(), 0, false, $timezone))->setTimezone($timezone);
    }

    /** Queues every scheduled function due at $now; returns how many. */
    public function dispatchDue(?Carbon $now = null): int
    {
        $now = ($now ?? now())->copy()->utc()->startOfMinute();
        $count = 0;

        ProjectFunction::query()
            ->with('project:id,timezone')
            ->where('trigger', 'schedule')
            ->whereNotNull('trigger_filter')
            ->whereHas('project.services', fn ($query) => $query->where('service', 'functions')->whereNotNull('enabled_at'))
            ->whereHas('project.user', fn ($query) => $query->where('is_suspended', false))
            ->each(function (ProjectFunction $function) use ($now, &$count): void {
                if (self::normalize((string) $function->trigger_filter) === null || ! (new CronExpression($function->trigger_filter))->isDue($now, $function->project->timezone)) {
                    return;
                }
                // Once per minute, even if the scheduler runs on several servers.
                if (! Cache::add("functions:schedule:{$function->id}:{$now->timestamp}", true, 120)) {
                    return;
                }

                RunTriggeredFunction::dispatch($function->id, self::event($function, $now), 1);
                $count++;
            });

        return $count;
    }

    /** @return array<string, mixed> */
    public static function event(ProjectFunction $function, Carbon $at): array
    {
        $timezone = $function->project->timezone;

        return [
            'type' => 'schedule',
            'schedule' => $function->trigger_filter,
            'timezone' => $timezone,
            'scheduled_at' => $at->copy()->setTimezone($timezone)->toIso8601String(),
            'timestamp' => now()->toIso8601String(),
        ];
    }
}
