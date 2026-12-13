<?php

namespace App\Services;

use RuntimeException;

/** A seed that cannot run, with every problem found. */
class SeedException extends RuntimeException
{
    /** @param list<string> $errors */
    public function __construct(public readonly array $errors)
    {
        parent::__construct(implode("\n", $errors));
    }
}
