import { useEffect, useState } from 'react';

const FALLBACK_ORIGIN = 'https://storage.mrsergio.dev';

/**
 * The public origin of this Cloudbase instance, used in code snippets. Starts
 * from a stable fallback so SSR and hydration render the same markup.
 */
export function useApiBase(): string {
    const [origin, setOrigin] = useState(FALLBACK_ORIGIN);

    useEffect(() => {
        setOrigin(window.location.origin);
    }, []);

    return origin;
}
