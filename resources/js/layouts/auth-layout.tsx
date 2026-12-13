import { GridBackdrop } from '@/components/backdrop';
import { CheckIcon } from '@/components/icons';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { CodeBlock } from '@/components/ui/code-block';
import { Link } from '@inertiajs/react';
import type { PropsWithChildren, ReactNode } from 'react';

const perks = [
    'Storage, Database et Auth dans un seul projet',
    'Une clé projet dans le .env, c’est tout',
    'SDK Flutter et PHP prêts à l’emploi',
];

const snippet = `final cloudbase = CloudbaseClient.fromEnvironment(); // URL + clé projet du .env

await cloudbase.requestOtp(email: 'ada@example.com');
final session = await cloudbase.verifyOtp(
  email: 'ada@example.com',
  code: '482913',
);`;

export function AuthLayout({
    title,
    description,
    footer,
    children,
}: PropsWithChildren<{
    title: string;
    description: string;
    footer: ReactNode;
}>) {
    return (
        <div className="bg-bg grid min-h-screen lg:grid-cols-[1fr_1.05fr]">
            <div className="flex flex-col px-6 py-6 sm:px-10">
                <div className="flex items-center justify-between">
                    <Link href="/">
                        <Logo />
                    </Link>
                    <ThemeToggle />
                </div>
                <div className="flex flex-1 items-center justify-center py-12">
                    <div className="animate-fade-in-up w-full max-w-sm">
                        <h1 className="text-fg text-2xl font-semibold tracking-tight">
                            {title}
                        </h1>
                        <p className="text-fg-muted mt-2 text-sm">
                            {description}
                        </p>
                        <div className="mt-8">{children}</div>
                        <div className="text-fg-muted mt-8 text-center text-sm">
                            {footer}
                        </div>
                    </div>
                </div>
                <p className="text-fg-subtle text-center text-xs">
                    En continuant, vous acceptez une utilisation raisonnable des
                    ressources gratuites.
                </p>
            </div>

            <div className="border-line bg-surface relative hidden overflow-hidden border-l lg:flex lg:flex-col lg:justify-center lg:px-14 xl:px-20">
                <GridBackdrop fade="center" spotlight />
                <div className="relative max-w-lg">
                    <p className="text-fg-subtle text-sm font-medium">
                        Cloudbase BaaS
                    </p>
                    <h2 className="text-fg mt-3 text-3xl font-semibold tracking-tight xl:text-4xl">
                        Votre backend, prêt avant votre café.
                    </h2>
                    <ul className="mt-6 flex flex-col gap-3">
                        {perks.map((perk) => (
                            <li
                                key={perk}
                                className="text-fg-muted flex items-center gap-3 text-sm"
                            >
                                <span className="bg-success-soft text-success flex h-5 w-5 items-center justify-center rounded-full">
                                    <CheckIcon size={12} strokeWidth={2.5} />
                                </span>
                                {perk}
                            </li>
                        ))}
                    </ul>
                    <CodeBlock
                        className="shadow-elevated mt-10"
                        title="main.dart"
                        snippets={[{ label: 'Auth OTP', code: snippet }]}
                    />
                </div>
            </div>
        </div>
    );
}
