import { createInertiaApp, type ResolvedComponent } from '@inertiajs/react';
import type { Page } from '@inertiajs/core';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import { Toaster } from '@/components/toaster';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

const appName = import.meta.env.VITE_APP_NAME || 'Cloudbase';

if (typeof document !== 'undefined') {
    void createInertiaApp({
        title: (title) => (title ? `${title} - ${appName}` : appName),
        resolve: (name) =>
            resolvePageComponent<ResolvedComponent>(
                `./pages/${name}.tsx`,
                import.meta.glob<ResolvedComponent>('./pages/**/*.tsx'),
            ),
        setup({ el, App, props }) {
            createRoot(el).render(
                <>
                    <App {...props} />
                    <Toaster initialPage={props.initialPage} />
                </>,
            );
        },
        progress: {
            color: '#2563eb',
        },
    });
}

export async function render(page: Page) {
    return createInertiaApp({
        page,
        render: renderToString,
        title: (title) => (title ? `${title} - ${appName}` : appName),
        resolve: (name) =>
            resolvePageComponent<ResolvedComponent>(
                `./pages/${name}.tsx`,
                import.meta.glob<ResolvedComponent>('./pages/**/*.tsx'),
            ),
        setup: ({ App, props }) => <App {...props} />,
    });
}
