import {
    BellIcon,
    CodeIcon,
    DatabaseIcon,
    ShieldIcon,
    StorageIcon,
    type IconComponent,
} from '@/components/icons';

export type ServiceKey = 'storage' | 'database' | 'auth' | 'functions' | 'push';

/** The one tile style used for every service icon: blue tint + blue ink. */
export const TILE = 'bg-tint text-tint-ink';

export type ServiceMeta = {
    key: ServiceKey;
    name: string;
    tagline: string;
    description: string;
    href: string | null;
    icon: IconComponent;
    available: boolean;
};

export const SERVICES: Record<ServiceKey, ServiceMeta> = {
    storage: {
        key: 'storage',
        name: 'Storage',
        tagline: 'Fichiers & médias',
        description:
            'Images et PDF servis par URL publique, avec quotas par projet.',
        href: '/dashboard/storage',
        icon: StorageIcon,
        available: true,
    },
    database: {
        key: 'database',
        name: 'Database',
        tagline: 'SQLite ou collections JSON',
        description:
            'Choisissez SQLite relationnel ou une API de documents JSON.',
        href: '/dashboard/databases',
        icon: DatabaseIcon,
        available: true,
    },
    auth: {
        key: 'auth',
        name: 'Authentication',
        tagline: 'E-mail, Google, passkeys',
        description:
            'Comptes, sessions, rôles : e-mail, code, Google, GitHub et passkeys.',
        href: '/dashboard/auth',
        icon: ShieldIcon,
        available: true,
    },
    functions: {
        key: 'functions',
        name: 'Fonctions',
        tagline: 'Code serveur & secrets',
        description:
            'Votre code TypeScript exécuté côté serveur, avec vos clés tierces en secrets.',
        href: '/dashboard/functions',
        icon: CodeIcon,
        available: true,
    },
    push: {
        key: 'push',
        name: 'Push',
        tagline: 'Notifications',
        description: 'Notifications push vers vos apps mobiles et web.',
        href: null,
        icon: BellIcon,
        available: false,
    },
};

export const SERVICE_ORDER: ServiceKey[] = [
    'storage',
    'database',
    'auth',
    'functions',
    'push',
];
