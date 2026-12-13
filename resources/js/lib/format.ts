export function formatBytes(bytes: number): string {
    if (bytes <= 0) return '0 o';

    if (bytes < 1024) return `${bytes} o`;

    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} Ko`;

    const mb = kb / 1024;
    if (mb < 1024) return `${mb.toFixed(mb < 10 ? 1 : 0)} Mo`;

    return `${(mb / 1024).toFixed(2)} Go`;
}

const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
});

export function formatDate(value: string | null | undefined): string {
    return value ? dateFormatter.format(new Date(value)) : '—';
}

export function formatDateTime(value: string | null | undefined): string {
    return value ? dateTimeFormatter.format(new Date(value)) : '—';
}

export function percentOf(used: number, total: number): number {
    return total > 0 ? (used / total) * 100 : 0;
}

const relativeFormatter = new Intl.RelativeTimeFormat('fr-FR', {
    numeric: 'auto',
});

/** "il y a 3 jours", "hier", "à l’instant"… */
export function formatRelative(value: string | null | undefined): string {
    if (!value) return '—';

    const seconds = (new Date(value).getTime() - Date.now()) / 1000;
    const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
        ['year', 31536000],
        ['month', 2592000],
        ['week', 604800],
        ['day', 86400],
        ['hour', 3600],
        ['minute', 60],
    ];

    for (const [unit, size] of units) {
        if (Math.abs(seconds) >= size)
            return relativeFormatter.format(Math.round(seconds / size), unit);
    }

    return 'à l’instant';
}
