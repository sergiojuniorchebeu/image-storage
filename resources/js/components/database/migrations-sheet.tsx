import { CheckIcon, CodeIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { inputClasses } from '@/components/ui/text-field';
import { formatDateTime, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ProjectDatabase } from '@/types/models';
import { router } from '@inertiajs/react';
import { useState } from 'react';

const EXAMPLE = `CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0
);`;

/** Applied migrations (newest first) and a form to apply the next one. */
export function MigrationsSheet({
    open,
    onClose,
    database,
}: {
    open: boolean;
    onClose: () => void;
    database: ProjectDatabase;
}) {
    const migrations = database.migrations ?? [];
    const [name, setName] = useState(`migration_${migrations.length + 1}`);
    const [sql, setSql] = useState(migrations.length === 0 ? EXAMPLE : '');
    const [applying, setApplying] = useState(false);

    const apply = () => {
        router.post(
            `/dashboard/databases/${database.uuid}/migrations`,
            { name, sql },
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => setApplying(true),
                onFinish: () => setApplying(false),
                onSuccess: () => {
                    setName(`migration_${migrations.length + 2}`);
                    setSql('');
                },
            },
        );
    };

    return (
        <Sheet
            open={open}
            onClose={onClose}
            title="Migrations"
            className="max-w-xl"
            footer={
                <>
                    <Button variant="ghost" onClick={onClose}>
                        Fermer
                    </Button>
                    <Button
                        className="flex-1"
                        onClick={apply}
                        disabled={applying || !name.trim() || !sql.trim()}
                    >
                        {applying ? 'Application…' : 'Appliquer la migration'}
                    </Button>
                </>
            }
        >
            <p className="text-fg-muted text-[13px]">
                Chaque migration a un nom unique et n’est appliquée qu’une fois.
                Son empreinte empêche toute modification silencieuse.
            </p>

            <h3 className="text-fg-muted mt-6 mb-2 text-xs font-medium">
                Historique · {migrations.length}
            </h3>
            {migrations.length === 0 ? (
                <p className="border-line-strong text-fg-subtle rounded-xl border border-dashed px-4 py-6 text-center text-[13px]">
                    Aucune migration appliquée pour le moment.
                </p>
            ) : (
                <ol className="border-line relative flex flex-col gap-0 rounded-xl border">
                    {migrations.map((migration, index) => (
                        <li
                            key={migration.id}
                            className={cn(
                                'flex items-center gap-3 px-4 py-2.5',
                                index > 0 && 'border-line border-t',
                            )}
                        >
                            <span className="bg-success-soft text-success flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
                                <CheckIcon size={11} strokeWidth={2.5} />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="text-fg block truncate font-mono text-[12.5px]">
                                    {migration.name}
                                </span>
                                <span className="text-fg-subtle block font-mono text-[10.5px]">
                                    {migration.checksum.slice(0, 12)}
                                </span>
                            </span>
                            <span
                                className="text-fg-subtle shrink-0 text-[11px]"
                                title={formatDateTime(migration.executed_at)}
                            >
                                {formatRelative(migration.executed_at)}
                            </span>
                        </li>
                    ))}
                </ol>
            )}

            <h3 className="text-fg-muted mt-8 mb-2 text-xs font-medium">
                Nouvelle migration
            </h3>
            <input
                value={name}
                onChange={(e) => setName(e.target.value.replace(/\s+/g, '_'))}
                placeholder="create_tasks"
                className={cn(inputClasses, 'font-mono text-[12.5px]')}
                aria-label="Nom de la migration"
            />
            <div className="border-code-line bg-code mt-3 flex overflow-hidden rounded-xl border">
                <span className="border-code-line text-code-muted flex items-start border-r px-2.5 py-3">
                    <CodeIcon size={13} />
                </span>
                <textarea
                    value={sql}
                    onChange={(e) => setSql(e.target.value)}
                    spellCheck={false}
                    rows={12}
                    placeholder="ALTER TABLE tasks ADD COLUMN due_at TEXT;"
                    className="text-code-fg placeholder:text-code-muted flex-1 resize-y bg-transparent p-3 font-mono text-[12px] leading-5 outline-none"
                    aria-label="SQL de la migration"
                />
            </div>
        </Sheet>
    );
}
