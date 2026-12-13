<?php

namespace App\Console\Commands;

use App\Services\Functions\FunctionScheduler;
use Illuminate\Console\Command;

class RunScheduledFunctions extends Command
{
    protected $signature = 'baas:run-scheduled-functions';

    protected $description = 'Queue the Cloudbase functions whose cron expression is due this minute';

    public function handle(FunctionScheduler $scheduler): int
    {
        $count = $scheduler->dispatchDue();
        $this->info("{$count} fonction(s) planifiée(s) lancée(s).");

        return self::SUCCESS;
    }
}
