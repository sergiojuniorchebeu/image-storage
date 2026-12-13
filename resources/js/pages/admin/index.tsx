import { UserRow } from '@/components/admin/user-row';
import { PageHeader } from '@/components/console/page-header';
import { SearchIcon, UsersIcon } from '@/components/icons';
import { EmptyState } from '@/components/ui/empty-state';
import { inputClasses } from '@/components/ui/text-field';
import { ConsoleLayout } from '@/layouts/console-layout';
import { formatBytes } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AdminUser } from '@/types/models';
import { Head } from '@inertiajs/react';
import { useState } from 'react';

export default function AdminIndex({
    users,
    totals,
}: {
    users: AdminUser[];
    totals: { users: number; files: number; used_bytes: number };
}) {
    const [query, setQuery] = useState('');
    const filtered = users.filter((user) =>
        `${user.name} ${user.email}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
    );
    const suspended = users.filter((user) => user.is_suspended).length;

    const stats = [
        ['Utilisateurs', totals.users],
        ['Suspendus', suspended],
        ['Fichiers', totals.files],
        ['Stockage utilisé', formatBytes(totals.used_bytes)],
    ];

    return (
        <ConsoleLayout breadcrumb="Utilisateurs">
            <Head title="Administration" />

            <PageHeader
                icon={<UsersIcon size={18} />}
                title="Utilisateurs"
                description="Gérez les comptes, les quotas et les accès API de la plateforme."
            />

            <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {stats.map(([label, value]) => (
                    <div
                        key={label}
                        className="border-line bg-surface rounded-xl border p-4"
                    >
                        <p className="text-fg-muted text-[13px]">{label}</p>
                        <p className="text-fg mt-1.5 text-xl font-semibold tabular-nums">
                            {value}
                        </p>
                    </div>
                ))}
            </div>

            <div className="mt-8 mb-3 flex items-center justify-between gap-3">
                <div className="relative w-full sm:max-w-xs">
                    <SearchIcon
                        size={14}
                        className="text-fg-subtle pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
                    />
                    <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Rechercher un nom ou un e-mail…"
                        className={cn(inputClasses, 'h-8 pl-8 text-[13px]')}
                    />
                </div>
                <span className="text-fg-subtle hidden text-xs sm:block">
                    {filtered.length} résultat(s)
                </span>
            </div>

            {filtered.length === 0 ? (
                <EmptyState
                    icon={<SearchIcon size={18} />}
                    title="Aucun utilisateur trouvé"
                />
            ) : (
                <div className="border-line bg-surface overflow-hidden rounded-xl border">
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[860px] text-left text-[13px]">
                            <thead>
                                <tr className="border-line bg-surface-2/50 text-fg-subtle border-b text-xs">
                                    <th className="px-4 py-2.5 font-medium">
                                        Utilisateur
                                    </th>
                                    <th className="px-4 py-2.5 font-medium">
                                        Statut
                                    </th>
                                    <th className="px-4 py-2.5 font-medium">
                                        Utilisation
                                    </th>
                                    <th className="px-4 py-2.5 font-medium">
                                        Quota
                                    </th>
                                    <th className="px-4 py-2.5 font-medium">
                                        API
                                    </th>
                                    <th className="px-4 py-2.5 font-medium">
                                        Inscrit
                                    </th>
                                    <th className="w-20 px-4 py-2.5" />
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map((user) => (
                                    <UserRow key={user.id} user={user} />
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </ConsoleLayout>
    );
}
