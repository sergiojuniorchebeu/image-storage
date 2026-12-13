import { KeyIcon } from '@/components/icons';
import { Value } from '@/components/console/value';
import { cn } from '@/lib/utils';

export type GridColumn = { name: string; type?: string; primary?: boolean };

/**
 * Spreadsheet-like grid (Supabase table editor): sticky header with column
 * types, row numbers, one compact line per row, horizontal scroll.
 */
export function DataGrid({
    columns,
    rows,
    onRowClick,
    selectedIndex,
    empty = 'Aucune ligne.',
    className,
}: {
    columns: GridColumn[];
    rows: Array<Record<string, unknown>>;
    onRowClick?: (index: number) => void;
    selectedIndex?: number | null;
    empty?: string;
    className?: string;
}) {
    if (columns.length === 0) {
        return (
            <p className="text-fg-subtle px-5 py-10 text-center text-[13px]">
                {empty}
            </p>
        );
    }

    return (
        <div className={cn('overflow-auto', className)}>
            <table className="w-max min-w-full border-separate border-spacing-0 text-left text-[12.5px]">
                <thead className="sticky top-0 z-10">
                    <tr>
                        <th className="border-line bg-surface-2 text-fg-subtle sticky left-0 z-10 w-10 border-r border-b px-2 py-2 text-right font-mono text-[10px] font-normal">
                            #
                        </th>
                        {columns.map((column) => (
                            <th
                                key={column.name}
                                className="border-line bg-surface-2 text-fg min-w-36 border-r border-b px-3 py-2 font-medium whitespace-nowrap last:border-r-0"
                            >
                                <span className="flex items-center gap-1.5">
                                    {column.primary && (
                                        <KeyIcon
                                            size={11}
                                            className="text-tint-ink"
                                        />
                                    )}
                                    {column.name}
                                    {column.type && (
                                        <span className="text-fg-subtle font-mono text-[10px] font-normal lowercase">
                                            {column.type}
                                        </span>
                                    )}
                                </span>
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.length === 0 ? (
                        <tr>
                            <td
                                colSpan={columns.length + 1}
                                className="text-fg-subtle px-5 py-10 text-center text-[13px]"
                            >
                                {empty}
                            </td>
                        </tr>
                    ) : (
                        rows.map((row, index) => (
                            <tr
                                key={index}
                                onClick={
                                    onRowClick
                                        ? () => onRowClick(index)
                                        : undefined
                                }
                                className={cn(
                                    'group',
                                    onRowClick && 'cursor-pointer',
                                    selectedIndex === index
                                        ? 'bg-brand-soft'
                                        : 'hover:bg-surface-2/60',
                                )}
                            >
                                <td className="border-line bg-surface text-fg-subtle group-hover:bg-surface-2 sticky left-0 border-r border-b px-2 py-1.5 text-right font-mono text-[10px]">
                                    {index + 1}
                                </td>
                                {columns.map((column) => (
                                    <td
                                        key={column.name}
                                        className="border-line text-fg max-w-72 border-r border-b px-3 py-1.5 last:border-r-0"
                                    >
                                        <Value
                                            value={row[column.name]}
                                            className="block"
                                        />
                                    </td>
                                ))}
                            </tr>
                        ))
                    )}
                </tbody>
            </table>
        </div>
    );
}
