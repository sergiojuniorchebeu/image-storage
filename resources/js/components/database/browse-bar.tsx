import { ChevronRightIcon, RefreshIcon, SearchIcon } from '@/components/icons';
import { cn } from '@/lib/utils';

/** Search + count + pagination row shared by the table editor and the collections explorer. */
export function BrowseBar({
    search,
    onSearch,
    placeholder,
    total,
    unit,
    page,
    lastPage,
    onPage,
    loading,
    onReload,
}: {
    search: string;
    onSearch: (value: string) => void;
    placeholder: string;
    total: number;
    unit: string;
    page: number;
    lastPage: number;
    onPage: (page: number) => void;
    loading: boolean;
    onReload: () => void;
}) {
    const pagerButton =
        'flex h-7 w-7 items-center justify-center rounded-md border border-line-strong text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:pointer-events-none disabled:opacity-40';

    return (
        <div className="border-line flex flex-wrap items-center gap-3 border-b px-4 py-2">
            <div className="relative min-w-48 flex-1">
                <SearchIcon
                    size={13}
                    className="text-fg-subtle pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"
                />
                <input
                    type="search"
                    value={search}
                    onChange={(e) => onSearch(e.target.value)}
                    placeholder={placeholder}
                    className="bg-surface-2 text-fg placeholder:text-fg-subtle focus:ring-fg/10 h-8 w-full rounded-md pr-3 pl-8 text-[12.5px] outline-none focus:ring-2"
                />
            </div>
            <div className="text-fg-subtle flex items-center gap-2 text-xs">
                <button
                    type="button"
                    onClick={onReload}
                    title="Actualiser"
                    className="text-fg-subtle hover:bg-surface-2 hover:text-fg flex h-7 w-7 items-center justify-center rounded-md"
                >
                    <RefreshIcon
                        size={13}
                        className={cn(loading && 'animate-spin')}
                    />
                </button>
                <span className="tabular-nums">
                    {total} {unit}
                </span>
                <span className="bg-line h-4 w-px" />
                <button
                    type="button"
                    className={pagerButton}
                    disabled={page <= 1}
                    onClick={() => onPage(page - 1)}
                    aria-label="Page précédente"
                >
                    <ChevronRightIcon size={13} className="rotate-180" />
                </button>
                <span className="min-w-12 text-center tabular-nums">
                    {page} / {lastPage}
                </span>
                <button
                    type="button"
                    className={pagerButton}
                    disabled={page >= lastPage}
                    onClick={() => onPage(page + 1)}
                    aria-label="Page suivante"
                >
                    <ChevronRightIcon size={13} />
                </button>
            </div>
        </div>
    );
}
