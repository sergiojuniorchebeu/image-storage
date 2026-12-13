import { LogoMark } from '@/components/logo';
import {
    STACK_LOGOS,
    StackMark,
    type StackLogo,
} from '@/components/stack-logos';
import { cn } from '@/lib/utils';

type Ring = {
    radius: number;
    duration: number;
    reverse?: boolean;
    logos: StackLogo[];
};

const RINGS: Ring[] = [
    { radius: 24, duration: 38, logos: STACK_LOGOS.slice(0, 4) },
    { radius: 44, duration: 60, reverse: true, logos: STACK_LOGOS.slice(4) },
];

/**
 * Stack logos orbiting the Cloudbase mark on two concentric rings. Positions are
 * percentages of the square container so it scales with its width; each chip
 * counter-rotates so the logos stay upright. Hover pauses everything.
 */
export function StackOrbit({ className }: { className?: string }) {
    return (
        <div
            className={cn(
                'group/orbit relative mx-auto aspect-square w-full max-w-[460px]',
                className,
            )}
        >
            {RINGS.map((ring) => (
                <div
                    key={ring.radius}
                    aria-hidden="true"
                    className="border-line-strong absolute rounded-full border border-dashed"
                    style={{
                        inset: `${50 - ring.radius}%`,
                    }}
                />
            ))}

            {RINGS.map((ring) => (
                <div
                    key={`spin-${ring.radius}`}
                    className="animate-orbit absolute inset-0 group-hover/orbit:[animation-play-state:paused]"
                    style={{
                        animationDuration: `${ring.duration}s`,
                        animationDirection: ring.reverse ? 'reverse' : 'normal',
                    }}
                >
                    {ring.logos.map((logo, index) => {
                        const angle = (index / ring.logos.length) * Math.PI * 2;

                        return (
                            <div
                                key={logo.name}
                                className="absolute -translate-x-1/2 -translate-y-1/2"
                                style={{
                                    left: `${50 + Math.cos(angle) * ring.radius}%`,
                                    top: `${50 + Math.sin(angle) * ring.radius}%`,
                                }}
                            >
                                <div
                                    className="animate-orbit group-hover/orbit:[animation-play-state:paused]"
                                    style={{
                                        animationDuration: `${ring.duration}s`,
                                        animationDirection: ring.reverse
                                            ? 'normal'
                                            : 'reverse',
                                    }}
                                >
                                    <div className="group/logo border-line bg-surface text-fg-subtle shadow-soft hover:border-brand/40 hover:text-brand relative flex h-11 w-11 items-center justify-center rounded-xl border transition-all duration-300 hover:-translate-y-0.5 sm:h-12 sm:w-12">
                                        <StackMark path={logo.path} size={20} />
                                        <span className="bg-fg text-bg pointer-events-none absolute top-full mt-2 rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap opacity-0 transition-opacity group-hover/logo:opacity-100">
                                            {logo.name}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ))}

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
                <span className="animate-soft-ping bg-brand/20 absolute inset-0 rounded-2xl" />
                <div className="border-line bg-surface shadow-elevated relative flex h-16 w-16 items-center justify-center rounded-2xl border">
                    <LogoMark className="h-9 w-9 rounded-xl" />
                </div>
            </div>
        </div>
    );
}
