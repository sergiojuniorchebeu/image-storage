<?php

namespace App\Jobs;

use App\Models\ProjectFunction;
use App\Services\Functions\FunctionService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Runs a background function for one event (no retry, like Firebase's default). */
class RunTriggeredFunction implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    /** @param array<string, mixed> $event */
    public function __construct(
        public readonly int $functionId,
        public readonly array $event,
        public readonly int $depth,
    ) {}

    public function handle(FunctionService $functions): void
    {
        $function = ProjectFunction::query()->with('project.user')->find($this->functionId);

        // Redeployed for another event, or the service was switched off since.
        if ($function === null || $function->trigger !== $this->event['type'] || ! $function->project->isServiceEnabled('functions') || $function->project->user?->is_suspended) {
            return;
        }

        $functions->trigger($function, $this->event, $this->depth);
    }
}
