import { Logo } from '@/components/logo';
import { Link } from '@inertiajs/react';

const columns = [
    {
        title: 'Produit',
        links: [
            { label: 'Storage', href: '/#produit' },
            { label: 'Database', href: '/#produit' },
            { label: 'Authentication', href: '/#produit' },
            { label: 'Fonctions', href: '/#produit' },
            { label: 'Tarifs', href: '/#tarifs' },
        ],
    },
    {
        title: 'Développeurs',
        links: [
            { label: 'Documentation', href: '/docs' },
            { label: 'Démarrage rapide', href: '/docs#quickstart' },
            { label: 'Référence API', href: '/docs#storage' },
            { label: 'SDK Flutter', href: '/docs#sdk' },
        ],
    },
    {
        title: 'Compte',
        links: [
            { label: 'Se connecter', href: '/login' },
            { label: 'Créer un compte', href: '/register' },
            { label: 'Console', href: '/dashboard' },
        ],
    },
];

export function Footer() {
    return (
        <footer className="border-line relative overflow-hidden border-t">
            <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.5fr_repeat(3,1fr)]">
                <div>
                    <Logo />
                    <p className="text-fg-muted mt-4 max-w-xs text-sm">
                        Le backend open et simple pour lancer vos apps Flutter,
                        web et mobiles en quelques minutes.
                    </p>
                </div>
                {columns.map((column) => (
                    <div key={column.title}>
                        <h4 className="text-fg-subtle text-xs font-semibold tracking-wider uppercase">
                            {column.title}
                        </h4>
                        <ul className="mt-4 flex flex-col gap-2.5">
                            {column.links.map((link) => (
                                <li key={link.label}>
                                    <Link
                                        href={link.href}
                                        className="text-fg-muted hover:text-fg text-sm transition-colors"
                                    >
                                        {link.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </div>
            <p
                aria-hidden="true"
                className="pointer-events-none -mb-[3vw] text-center text-[19vw] leading-[0.8] font-bold tracking-[-0.06em] text-transparent select-none [-webkit-text-stroke:1px_var(--line-strong)]"
            >
                Cloudbase
            </p>
            <div className="border-line bg-bg relative border-t">
                <div className="text-fg-subtle mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <p>
                        © {new Date().getFullYear()} Cloudbase · Hébergé chez
                        KENNHOSTING
                    </p>
                    <p>Designed by Sergio Junior Chebeu</p>
                </div>
            </div>
        </footer>
    );
}
