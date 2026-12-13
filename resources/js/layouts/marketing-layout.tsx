import { Footer } from '@/components/footer';
import { ArrowRightIcon, MenuIcon, XIcon } from '@/components/icons';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { ButtonLink } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Link, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState, type PropsWithChildren } from 'react';

const ANNOUNCEMENT_KEY = 'cloudbase-announcement-realtime-functions';

/** Dismissible top strip, remembered per browser. */
function Announcement({
    visible,
    onClose,
}: {
    visible: boolean;
    onClose: () => void;
}) {
    return (
        <div
            className={cn(
                'grid transition-all duration-300 ease-out',
                visible
                    ? 'grid-rows-[1fr] opacity-100'
                    : 'grid-rows-[0fr] opacity-0',
            )}
        >
            <div className="overflow-hidden">
                <div className="border-line bg-surface text-fg-muted flex items-center justify-center gap-3 border-b px-10 py-2 text-[13px]">
                    <span className="bg-brand text-brand-fg rounded-md px-1.5 py-0.5 text-[11px] font-semibold">
                        Nouveau
                    </span>
                    <span className="truncate">
                        Base de données en temps réel, et fonctions déclenchées
                        par événement ou planifiées.
                    </span>
                    <Link
                        href="/docs#functions"
                        className="text-brand-ink shrink-0 font-medium underline-offset-4 hover:underline"
                    >
                        Lire la doc
                    </Link>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Fermer l’annonce"
                        className="text-fg-subtle hover:bg-surface-2 hover:text-fg absolute right-3 rounded-md p-1"
                    >
                        <XIcon size={14} />
                    </button>
                </div>
            </div>
        </div>
    );
}

const links = [
    { href: '/#produit', label: 'Produit' },
    { href: '/#workflow', label: 'Workflow' },
    { href: '/#tarifs', label: 'Tarifs' },
    { href: '/docs', label: 'Docs' },
];

/** Nav links with a soft pill that glides to whichever link is hovered. */
function NavLinks() {
    const { url } = usePage();
    const listRef = useRef<HTMLDivElement>(null);
    const [pill, setPill] = useState<{ left: number; width: number } | null>(
        null,
    );

    const moveTo = (el: HTMLElement) => {
        const parent = listRef.current?.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        if (parent)
            setPill({ left: rect.left - parent.left, width: rect.width });
    };

    return (
        <div
            ref={listRef}
            className="relative hidden items-center md:flex"
            onMouseLeave={() => setPill(null)}
        >
            <span
                aria-hidden="true"
                className={cn(
                    'bg-surface-2 absolute inset-y-0 rounded-lg transition-all duration-300 ease-out',
                    pill ? 'opacity-100' : 'opacity-0',
                )}
                style={
                    pill ? { left: pill.left, width: pill.width } : undefined
                }
            />
            {links.map((link) => (
                <Link
                    key={link.href}
                    href={link.href}
                    onMouseEnter={(e) => moveTo(e.currentTarget)}
                    className={cn(
                        'relative rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors',
                        url.startsWith(link.href)
                            ? 'text-fg'
                            : 'text-fg-muted hover:text-fg',
                    )}
                >
                    {link.label}
                </Link>
            ))}
        </div>
    );
}

export function MarketingLayout({ children }: PropsWithChildren) {
    const { auth } = usePage().props;
    const [scrolled, setScrolled] = useState(false);
    const [hidden, setHidden] = useState(false);
    const [open, setOpen] = useState(false);
    const [announcement, setAnnouncement] = useState(false);

    useEffect(() => {
        try {
            setAnnouncement(
                localStorage.getItem(ANNOUNCEMENT_KEY) !== 'closed',
            );
        } catch {
            setAnnouncement(true);
        }
    }, []);

    const closeAnnouncement = () => {
        setAnnouncement(false);
        try {
            localStorage.setItem(ANNOUNCEMENT_KEY, 'closed');
        } catch {
            // Not persisted; it simply comes back next visit.
        }
    };

    useEffect(() => {
        let last = window.scrollY;

        const onScroll = () => {
            const y = window.scrollY;
            setScrolled(y > 12);
            // Hide while scrolling down past the hero, reveal on any scroll up.
            setHidden(y > 240 && y > last + 4);
            if (y < last - 4) setHidden(false);
            last = y;
        };

        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });

        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    const consoleHref = auth.user?.role === 'admin' ? '/admin' : '/dashboard';

    return (
        <div className="bg-bg flex min-h-screen flex-col">
            <header
                className={cn(
                    'fixed inset-x-0 top-0 z-40 transition-transform duration-300 ease-out',
                    hidden && !open && '-translate-y-[120%]',
                )}
            >
                <div className="relative">
                    <Announcement
                        visible={announcement && !scrolled}
                        onClose={closeAnnouncement}
                    />
                </div>
                <div className="flex justify-center px-3 pt-3 sm:pt-4">
                    <div
                        className={cn(
                            'w-full max-w-5xl rounded-2xl border transition-all duration-300',
                            scrolled || open
                                ? 'border-line bg-surface/80 shadow-soft backdrop-blur-xl'
                                : 'border-transparent bg-transparent',
                        )}
                    >
                        <div className="flex h-14 items-center justify-between gap-4 pr-2 pl-4">
                            <Link href="/" className="shrink-0">
                                <Logo />
                            </Link>

                            <NavLinks />

                            <div className="flex items-center gap-1.5">
                                <ThemeToggle />
                                <div className="hidden items-center gap-1.5 sm:flex">
                                    {auth.user ? (
                                        <ButtonLink
                                            href={consoleHref}
                                            size="sm"
                                        >
                                            Console
                                        </ButtonLink>
                                    ) : (
                                        <>
                                            <ButtonLink
                                                href="/login"
                                                variant="ghost"
                                                size="sm"
                                            >
                                                Connexion
                                            </ButtonLink>
                                            <ButtonLink
                                                href="/register"
                                                size="sm"
                                            >
                                                Commencer
                                            </ButtonLink>
                                        </>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setOpen((v) => !v)}
                                    className="text-fg-muted hover:bg-surface-2 rounded-lg p-2 md:hidden"
                                    aria-label="Menu"
                                    aria-expanded={open}
                                >
                                    {open ? (
                                        <XIcon size={18} />
                                    ) : (
                                        <MenuIcon size={18} />
                                    )}
                                </button>
                            </div>
                        </div>

                        {open && (
                            <div className="animate-fade-in border-line border-t p-3 md:hidden">
                                <nav className="flex flex-col">
                                    {links.map((link) => (
                                        <Link
                                            key={link.href}
                                            href={link.href}
                                            onClick={() => setOpen(false)}
                                            className="text-fg-muted hover:bg-surface-2 hover:text-fg flex items-center justify-between rounded-lg px-3 py-2.5 text-sm"
                                        >
                                            {link.label}
                                            <ArrowRightIcon
                                                size={13}
                                                className="text-fg-subtle"
                                            />
                                        </Link>
                                    ))}
                                </nav>
                                <div className="mt-3 grid grid-cols-2 gap-2">
                                    {auth.user ? (
                                        <ButtonLink
                                            href={consoleHref}
                                            className="col-span-2"
                                        >
                                            Ouvrir la console
                                        </ButtonLink>
                                    ) : (
                                        <>
                                            <ButtonLink
                                                href="/login"
                                                variant="secondary"
                                            >
                                                Connexion
                                            </ButtonLink>
                                            <ButtonLink href="/register">
                                                Commencer
                                            </ButtonLink>
                                        </>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </header>

            <main className="flex-1 pt-20">{children}</main>
            <Footer />
        </div>
    );
}
