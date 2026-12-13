<?php

namespace App\Console\Commands;

use App\Models\ProjectDatabase;
use App\Services\ProjectDatabaseService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;

class BackupProjectDatabases extends Command
{
    protected $signature = 'baas:backup-databases';

    protected $description = 'Create and prune private SQLite backups for Cloudbase projects';

    public function handle(ProjectDatabaseService $databases): int
    {
        $count = 0;
        ProjectDatabase::query()->with('project')->each(function (ProjectDatabase $database) use ($databases, &$count): void {
            if ($databases->backup($database) !== null) {
                $count++;
            }
        });
        File::ensureDirectoryExists((string) config('baas.backup_path'));
        $cutoff = now()->subDays((int) config('baas.backup_retention_days'));
        foreach (File::allFiles((string) config('baas.backup_path')) as $file) {
            if ($file->getMTime() < $cutoff->getTimestamp()) {
                File::delete($file->getPathname());
            }
        }
        $this->info("{$count} sauvegarde(s) créée(s).");

        return self::SUCCESS;
    }
}
