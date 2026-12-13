<?php

namespace App\Services\Functions;

/** What a function invocation produced: an HTTP response, or an error. */
final class FunctionResult
{
    /** @param array<string, string> $headers */
    public function __construct(
        public readonly int $status,
        public readonly array $headers,
        public readonly string $body,
        public readonly string $logs,
        public readonly ?string $error,
        public readonly int $durationMs,
    ) {}

    public static function failure(int $status, string $error, string $logs, int $durationMs): self
    {
        return new self($status, ['Content-Type' => 'application/json'], (string) json_encode([
            'message' => $error,
            'code' => $status === 504 ? 'function_timeout' : 'function_error',
        ], JSON_UNESCAPED_UNICODE), $logs, $error, $durationMs);
    }
}
