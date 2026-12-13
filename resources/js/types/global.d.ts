import type { Auth } from '@/types/auth';

declare module 'react' {
    interface InputHTMLAttributes<T> {
        passwordrules?: string;
    }
}

type Flash = {
    success?: string | null;
    error?: string | null;
    api_token?: string | null;
    public_api_key?: string | null;
    revealed_secret?: string | null;
    new_server_key?: string | null;
    database_query?: {
        database_uuid: string;
        sql: string;
        result: {
            kind: 'rows' | 'success';
            columns?: string[];
            rows?: Array<Record<string, unknown>>;
            affected?: number;
        };
    } | null;
};

type SharedProject = {
    uuid: string;
    name: string;
    slug: string;
    plan: string;
};

declare module '@inertiajs/core' {
    export interface InertiaConfig {
        sharedPageProps: {
            name: string;
            auth: Auth;
            flash: Flash;
            project: SharedProject | null;
            projects: SharedProject[];
            enabledServices: string[];
            sidebarOpen: boolean;
            [key: string]: unknown;
        };
    }
}
