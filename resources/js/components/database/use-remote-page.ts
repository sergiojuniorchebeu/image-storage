import { useCallback, useEffect, useRef, useState } from 'react';

export type RemotePage<T> = {
    items: T[];
    total: number;
    lastPage: number;
};

/**
 * Loads one page of rows/documents from a dashboard JSON endpoint, with a
 * debounced search, pagination, a loading flag and `reload()` to call after
 * any mutation. `fallback` is shown until the first response arrives.
 */
export function useRemotePage<T>(
    url: string | null,
    parse: (payload: unknown) => RemotePage<T>,
    fallback: T[],
) {
    const [page, setPage] = useState(1);
    const [search, setSearchValue] = useState('');
    const [data, setData] = useState<RemotePage<T> | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [version, setVersion] = useState(0);
    const parseRef = useRef(parse);
    parseRef.current = parse;

    // A different table/collection starts from a clean slate.
    useEffect(() => {
        setPage(1);
        setSearchValue('');
        setData(null);
    }, [url]);

    useEffect(() => {
        if (!url) return;

        const controller = new AbortController();
        const timer = window.setTimeout(
            () => {
                setLoading(true);
                setError(null);
                const query = new URLSearchParams({
                    page: String(page),
                    search,
                });

                fetch(`${url}?${query}`, {
                    headers: { Accept: 'application/json' },
                    signal: controller.signal,
                })
                    .then(async (response) => {
                        const payload: unknown = await response
                            .json()
                            .catch(() => null);
                        if (!response.ok) {
                            throw new Error(
                                (payload as { message?: string } | null)
                                    ?.message ?? 'Chargement impossible.',
                            );
                        }

                        return payload;
                    })
                    .then((payload) => setData(parseRef.current(payload)))
                    .catch((e: unknown) => {
                        if (
                            e instanceof DOMException &&
                            e.name === 'AbortError'
                        )
                            return;
                        setError(
                            e instanceof Error
                                ? e.message
                                : 'Chargement impossible.',
                        );
                    })
                    .finally(() => setLoading(false));
            },
            search ? 250 : 0,
        );

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [url, page, search, version]);

    const setSearch = useCallback((value: string) => {
        setSearchValue(value);
        setPage(1);
    }, []);

    const reload = useCallback(() => setVersion((v) => v + 1), []);

    return {
        items: data?.items ?? fallback,
        total: data?.total ?? fallback.length,
        lastPage: Math.max(1, data?.lastPage ?? 1),
        page,
        setPage,
        search,
        setSearch,
        loading,
        error,
        reload,
    };
}
