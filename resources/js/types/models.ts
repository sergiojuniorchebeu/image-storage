export type StoredFile = {
    id: number;
    uuid: string;
    user_id: number;
    original_name: string;
    path: string;
    disk: string;
    mime_type: string;
    type: 'image' | 'pdf';
    size: number;
    url: string;
    created_at: string;
    updated_at: string;
};

export type AdminUser = {
    id: number;
    name: string;
    email: string;
    role: 'student' | 'admin';
    storage_quota_mb: number;
    is_suspended: boolean;
    files_count: number;
    used_bytes: number;
    has_api_token: boolean;
    created_at: string;
    files: StoredFile[];
};

export type ClientAccessMode = 'test' | 'owner' | 'locked' | 'custom';

export type ServiceAccess = {
    client_access: ClientAccessMode;
    client_access_expires_at: string | null;
    /** Rules as JSON text: the custom ones, or the current preset's equivalent. */
    rules?: string;
    templates?: Record<
        'test' | 'owner' | 'public_read' | 'admin_write' | 'locked',
        string
    >;
};

export type ProjectServiceRow = {
    service: 'storage' | 'database' | 'auth' | 'functions' | 'push';
    enabled_at: string | null;
} & Partial<ServiceAccess>;

export type ProjectDatabase = {
    id: number;
    uuid: string;
    name: string;
    engine: 'sqlite' | 'collections';
    used_bytes: number;
    quota_bytes: number;
    created_at: string;
    collections: Array<{
        id: number;
        name: string;
        slug: string;
        created_at: string;
        count?: number;
        records: Array<{
            id: string;
            data: Record<string, unknown>;
            created_at: string;
            updated_at: string;
        }>;
    }>;
    tables: Array<{
        name: string;
        columns: Array<{
            name: string;
            type: string;
            nullable: boolean;
            primary: boolean;
        }>;
        rows: Array<Record<string, unknown>>;
        count?: number;
    }>;
    migrations?: Array<{
        id: number;
        name: string;
        checksum: string;
        executed_at: string;
    }>;
    activities?: Array<{
        id: number;
        action: string;
        context: Record<string, unknown> | null;
        created_at: string;
        user: { id: number; name: string } | null;
    }>;
};

export type ProjectAuthUser = {
    uuid: string;
    email: string;
    name: string | null;
    email_verified_at: string | null;
    created_at: string;
};

export type ApiKeyRow = {
    id: number;
    name: string;
    type: 'public' | 'secret';
    key_prefix: string;
    last_used_at: string | null;
    revoked_at: string | null;
    created_at: string;
};
