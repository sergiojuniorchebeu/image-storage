<?php

namespace App\Services\Functions;

use App\Models\ProjectFunction;
use Closure;
use Illuminate\Support\Facades\File;
use RuntimeException;
use Throwable;

/**
 * Runs a project's function in its own short-lived process.
 *
 * Isolation:
 *  - a clean environment: only the project's secrets and CLOUDBASE_* (never
 *    APP_KEY, database passwords or other projects' secrets);
 *  - Deno: network only (cloud metadata blocked, loopback too in production),
 *    env limited to those names, no file, process or FFI access;
 *  - Node (fallback): permission model, reads limited to the function's own
 *    folder, no writes, child processes, workers or addons;
 *  - a memory cap and a hard timeout (the process is killed).
 *
 * The request goes in as the first line on stdin. While it runs, the function
 * may ask the host for admin operations (ctx.admin): one RPC_MARKER line on
 * stdout per call, answered with one line on stdin.
 */
class FunctionRunner
{
    public const MARKER = '@@CLOUDBASE_RESULT@@';

    public const RPC_MARKER = '@@CLOUDBASE_RPC@@';

    public const MAX_RPC_CALLS = 500;

    /** @var array{name: string, binary: string, version: string}|false|null */
    private static array|false|null $runtime = null;

    /**
     * The runtime functions use, or null when none is available.
     *
     * @return array{name: string, binary: string, version: string}|null
     */
    public function runtime(): ?array
    {
        if (self::$runtime === null) {
            self::$runtime = $this->detect() ?? false;
        }

        return self::$runtime ?: null;
    }

    /** Writes the function's files for its current version. */
    public function deploy(ProjectFunction $function): string
    {
        $dir = $this->directory($function);
        File::ensureDirectoryExists($dir);
        File::put("{$dir}/function.ts", $function->code);
        File::copy(resource_path('functions/_bootstrap.ts'), "{$dir}/_bootstrap.ts");
        File::copy(resource_path('functions/main.ts'), "{$dir}/main.ts");

        // Older versions are no longer reachable.
        foreach (File::directories(dirname($dir)) as $old) {
            if ($old !== $dir) {
                File::deleteDirectory($old);
            }
        }

        return $dir;
    }

    public function remove(ProjectFunction $function): void
    {
        File::deleteDirectory(dirname($this->directory($function)));
    }

    /**
     * @param  array{method: string, url: string, headers: array<string, string>, body: string}  $request
     * @param  array<string, mixed>  $context  passed to the handler as its second argument
     * @param  array<string, string>  $env  secrets and CLOUDBASE_* variables
     * @param  (Closure(string, array<string, mixed>): mixed)|null  $rpc  answers ctx.admin calls
     */
    public function invoke(ProjectFunction $function, array $request, array $context, array $env, ?Closure $rpc = null): FunctionResult
    {
        $runtime = $this->runtime() ?? throw new RuntimeException('Aucun moteur de fonctions : installez Deno (recommandé) ou Node 22+, puis indiquez son chemin dans BAAS_DENO_PATH / BAAS_NODE_PATH.');
        $dir = $this->directory($function);
        if (! is_file("{$dir}/main.ts")) {
            $this->deploy($function);
        }

        $timeout = min($function->timeout ?? (int) config('baas.functions.timeout'), 60);
        $input = json_encode([
            'method' => $request['method'],
            'url' => $request['url'],
            'headers' => $request['headers'],
            'body' => base64_encode($request['body']),
            'context' => $context,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);

        $started = hrtime(true);
        [$stdout, $stderr, $timedOut, $exitCode] = $this->execute($this->command($runtime, $dir, array_keys($env)), $dir, $this->environment($env), $input, $timeout, $rpc);
        $duration = (int) ((hrtime(true) - $started) / 1_000_000);

        if ($timedOut) {
            return FunctionResult::failure(504, "Délai dépassé : la fonction a été arrêtée après {$timeout} s.", $this->trimLogs($stderr), $duration);
        }

        $position = strrpos($stdout, self::MARKER);
        if ($position === false) {
            $message = $this->firstError($stderr) ?? "La fonction s’est arrêtée sans réponse (code {$exitCode}).";

            return FunctionResult::failure(500, $message, $this->trimLogs($stderr), $duration);
        }

        $payload = json_decode(substr($stdout, $position + strlen(self::MARKER)), true);
        $logs = implode("\n", (array) ($payload['logs'] ?? []));

        if (! is_array($payload) || ($payload['ok'] ?? false) !== true) {
            return FunctionResult::failure(500, (string) ($payload['error'] ?? 'Réponse illisible.'), trim($logs."\n".($payload['stack'] ?? '')), $duration);
        }

        $body = base64_decode((string) ($payload['body'] ?? ''), true) ?: '';
        if (strlen($body) > (int) config('baas.functions.max_response_bytes')) {
            return FunctionResult::failure(502, 'La réponse de la fonction dépasse la taille maximale.', $logs, $duration);
        }

        return new FunctionResult((int) $payload['status'], $this->headers((array) ($payload['headers'] ?? [])), $body, $logs, null, $duration);
    }

    /** @return array{name: string, binary: string, version: string}|null */
    private function detect(): ?array
    {
        $choice = (string) config('baas.functions.runtime', 'auto');
        $candidates = match ($choice) {
            'deno' => ['deno'],
            'node' => ['node'],
            // Node is a fallback for development: production needs Deno's
            // network deny-list, unless Node is chosen explicitly.
            default => app()->isProduction() ? ['deno'] : ['deno', 'node'],
        };

        foreach ($candidates as $name) {
            $binary = $this->find((string) config("baas.functions.{$name}"), $name);
            if ($binary === null) {
                continue;
            }

            $version = trim((string) shell_exec(escapeshellarg($binary).' --version 2>/dev/null'));
            $version = preg_match('/\d+\.\d+\.\d+/', $version, $match) ? $match[0] : '';
            // Node needs the permission model and native TypeScript (22.6+).
            if ($name === 'node' && version_compare($version, '22.6.0', '<')) {
                continue;
            }

            return ['name' => $name, 'binary' => $binary, 'version' => $version];
        }

        return null;
    }

    private function find(string $configured, string $name): ?string
    {
        if (str_contains($configured, '/')) {
            return is_executable($configured) ? $configured : null;
        }

        $dirs = [...explode(PATH_SEPARATOR, (string) getenv('PATH')), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', (getenv('HOME') ?: '').'/.deno/bin'];
        foreach (array_unique(array_filter($dirs)) as $dir) {
            if (is_executable("{$dir}/{$configured}")) {
                return "{$dir}/{$configured}";
            }
        }

        return null;
    }

    /**
     * @param  array{name: string, binary: string, version: string}  $runtime
     * @param  list<string>  $envNames
     * @return list<string>
     */
    private function command(array $runtime, string $dir, array $envNames): array
    {
        $memory = (int) config('baas.functions.memory_mb');

        if ($runtime['name'] === 'deno') {
            $denied = ['169.254.169.254', 'metadata.google.internal'];
            if (app()->isProduction()) {
                $denied = [...$denied, '127.0.0.1', 'localhost', '0.0.0.0', '[::1]'];
            }

            return [
                $runtime['binary'], 'run', '--quiet', '--no-prompt', '--no-config', '--no-lock',
                '--allow-net', '--deny-net='.implode(',', $denied),
                '--allow-env='.implode(',', $envNames ?: ['CLOUDBASE_URL']),
                '--allow-import',
                "--v8-flags=--max-old-space-size={$memory}",
                "{$dir}/main.ts",
            ];
        }

        return [
            $runtime['binary'], '--permission', "--allow-fs-read={$dir}",
            "--max-old-space-size={$memory}", '--disable-warning=ExperimentalWarning', '--no-deprecation',
            "{$dir}/main.ts",
        ];
    }

    /**
     * Only these variables reach the process (proc_open replaces the whole
     * environment), so the host's secrets never leak into a function.
     *
     * @param  array<string, string>  $env
     * @return array<string, string>
     */
    private function environment(array $env): array
    {
        $base = (string) config('baas.functions.path');

        return [
            ...$env,
            'PATH' => '/usr/bin:/bin',
            'HOME' => sys_get_temp_dir(),
            'DENO_DIR' => "{$base}/.deno-cache",
            'NO_COLOR' => '1',
        ];
    }

    /**
     * @param  list<string>  $command
     * @param  array<string, string>  $env
     * @param  (Closure(string, array<string, mixed>): mixed)|null  $rpc
     * @return array{0: string, 1: string, 2: bool, 3: int}
     */
    private function execute(array $command, string $cwd, array $env, string $input, int $timeout, ?Closure $rpc): array
    {
        $process = proc_open($command, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, $cwd, $env);
        if (! is_resource($process)) {
            throw new RuntimeException('Impossible de démarrer la fonction.');
        }

        // stdin stays open: ctx.admin answers go there.
        @fwrite($pipes[0], $input."\n");
        stream_set_blocking($pipes[1], false);
        stream_set_blocking($pipes[2], false);

        // $stdout holds what is not yet a full line; finished lines other
        // than ctx.admin calls (the result) go to $output.
        $stdout = $stderr = $output = '';
        $calls = 0;
        $deadline = microtime(true) + $timeout;
        $limit = (int) config('baas.functions.max_response_bytes') * 2;
        $rpcLimit = (int) config('baas.functions.max_rpc_bytes', 16 * 1024 * 1024);
        $timedOut = false;

        while (! feof($pipes[1]) || ! feof($pipes[2])) {
            $remaining = $deadline - microtime(true);
            if ($remaining <= 0 || strlen($output) > $limit || strlen($stdout) > $limit + $rpcLimit) {
                $timedOut = $remaining <= 0;
                proc_terminate($process, 9);
                break;
            }

            $read = array_filter([$pipes[1], $pipes[2]], fn ($pipe) => ! feof($pipe));
            $write = $except = null;
            if (stream_select($read, $write, $except, 0, 200_000) === false) {
                break;
            }
            $searched = strlen($stdout); // no newline before this point
            foreach ($read as $pipe) {
                $chunk = (string) fread($pipe, 1 << 20);
                $pipe === $pipes[1] ? $stdout .= $chunk : $stderr .= substr($chunk, 0, 20000);
            }

            // Big payloads (files in base64) pass through here: copy each
            // line once and drop the buffer before handling it.
            while (($end = strpos($stdout, "\n", min($searched, strlen($stdout)))) !== false) {
                $searched = 0;
                if (! str_starts_with($stdout, self::RPC_MARKER)) {
                    $output .= substr($stdout, 0, $end + 1);
                    $stdout = substr($stdout, $end + 1);

                    continue;
                }

                $json = substr($stdout, strlen(self::RPC_MARKER), $end - strlen(self::RPC_MARKER));
                $stdout = substr($stdout, $end + 1);
                $answer = ++$calls > self::MAX_RPC_CALLS
                    ? ['ok' => false, 'error' => 'Trop d’appels à ctx.admin dans une seule exécution.']
                    : $this->answer($rpc, $json);
                $encoded = json_encode($answer, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
                unset($answer);
                @fwrite($pipes[0], (string) $encoded);
                @fwrite($pipes[0], "\n");
                unset($encoded);
            }
        }
        $stdout = $output.$stdout;

        @fclose($pipes[0]);
        fclose($pipes[1]);
        fclose($pipes[2]);
        $exitCode = proc_close($process);

        return [$stdout, $stderr, $timedOut, $exitCode];
    }

    /**
     * @param  (Closure(string, array<string, mixed>): mixed)|null  $rpc
     * @return array{id: mixed, ok: bool, result?: mixed, error?: string}
     */
    private function answer(?Closure $rpc, string &$json): array
    {
        $call = json_decode($json, true);
        $json = ''; // the caller's copy: freed before the operation runs
        $id = is_array($call) ? ($call['id'] ?? null) : null;

        if ($rpc === null || ! is_array($call) || ! is_string($call['op'] ?? null)) {
            return ['id' => $id, 'ok' => false, 'error' => 'ctx.admin n’est pas disponible ici.'];
        }

        try {
            return ['id' => $id, 'ok' => true, 'result' => $rpc($call['op'], is_array($call['args'] ?? null) ? $call['args'] : [])];
        } catch (RuntimeException $exception) {
            return ['id' => $id, 'ok' => false, 'error' => $exception->getMessage()];
        } catch (Throwable $exception) {
            report($exception);

            return ['id' => $id, 'ok' => false, 'error' => 'Erreur interne pendant l’appel à ctx.admin.'];
        }
    }

    /**
     * @param  list<array{0: string, 1: string}>  $headers
     * @return array<string, string>
     */
    private function headers(array $headers): array
    {
        $kept = [];
        foreach ($headers as $pair) {
            [$name, $value] = $pair + ['', ''];
            $lower = strtolower((string) $name);
            if ($lower === '' || in_array($lower, ['content-length', 'transfer-encoding', 'connection', 'set-cookie', 'keep-alive'], true)) {
                continue;
            }
            $kept[(string) $name] = (string) $value;
        }

        return $kept;
    }

    private function firstError(string $stderr): ?string
    {
        foreach (preg_split('/\R/', $stderr) ?: [] as $line) {
            $line = trim(preg_replace('/\e\[[0-9;]*m/', '', $line) ?? '');
            if (preg_match('/(Error|error:|Exception)/', $line)) {
                return mb_substr($line, 0, 500);
            }
        }

        return null;
    }

    private function trimLogs(string $stderr): string
    {
        return mb_substr(trim(preg_replace('/\e\[[0-9;]*m/', '', $stderr) ?? ''), 0, 5000);
    }

    private function directory(ProjectFunction $function): string
    {
        $function->loadMissing('project');

        return rtrim((string) config('baas.functions.path'), '/')."/{$function->project->uuid}/{$function->name}/v{$function->version}";
    }
}
