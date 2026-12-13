import { cn } from '@/lib/utils';
import { useEffect, useId, useRef, type CSSProperties } from 'react';

/**
 * Decorative background: a faint grid faded at the edges, a fine grain and,
 * optionally, a brighter grid revealed around the cursor. Place it as the
 * first child of a `relative` container.
 */
export function GridBackdrop({
    fade = 'top',
    spotlight = false,
    noise = true,
    className,
}: {
    fade?: 'top' | 'center';
    spotlight?: boolean;
    noise?: boolean;
    className?: string;
}) {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = ref.current;
        const host = el?.parentElement;
        if (!spotlight || !el || !host) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;

        let frame = 0;
        const onMove = (e: PointerEvent) => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const rect = host.getBoundingClientRect();
                el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                el.style.setProperty('--my', `${e.clientY - rect.top}px`);
            });
        };
        const onLeave = () => {
            el.style.setProperty('--mx', '-999px');
            el.style.setProperty('--my', '-999px');
        };

        host.addEventListener('pointermove', onMove);
        host.addEventListener('pointerleave', onLeave);

        return () => {
            cancelAnimationFrame(frame);
            host.removeEventListener('pointermove', onMove);
            host.removeEventListener('pointerleave', onLeave);
        };
    }, [spotlight]);

    return (
        <div
            ref={ref}
            aria-hidden="true"
            className={cn(
                'pointer-events-none absolute inset-0 overflow-hidden',
                className,
            )}
        >
            <div
                className={cn(
                    'bg-grid absolute inset-0',
                    fade === 'top' ? 'mask-fade-top' : 'mask-fade-center',
                )}
            />
            {spotlight && (
                <div className="bg-grid-strong mask-spotlight absolute inset-0" />
            )}
            {noise && <div className="bg-noise absolute inset-0" />}
        </div>
    );
}

type Pattern = 'dots' | 'grid' | 'hatch';
type Fade = 'top' | 'bottom' | 'center' | 'edges' | 'left' | 'right';

const FADES: Record<Fade, string> = {
    top: 'mask-fade-top',
    bottom: 'mask-fade-bottom',
    center: 'mask-fade-center',
    edges: 'mask-fade-edges',
    left: 'mask-fade-left',
    right: 'mask-fade-right',
};

/**
 * Quiet SVG pattern behind a section (dots, grid or diagonal hatch), faded
 * out with a mask so it never competes with the content.
 */
export function PatternBackdrop({
    pattern = 'dots',
    fade = 'center',
    className,
}: {
    pattern?: Pattern;
    fade?: Fade;
    className?: string;
}) {
    const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
    const size = pattern === 'dots' ? 20 : pattern === 'grid' ? 40 : 14;

    return (
        <svg
            aria-hidden="true"
            className={cn(
                'pointer-events-none absolute inset-0 h-full w-full',
                FADES[fade],
                className,
            )}
            style={{ color: 'var(--grid-line-strong)' }}
        >
            <defs>
                <pattern
                    id={id}
                    width={size}
                    height={size}
                    patternUnits="userSpaceOnUse"
                >
                    {pattern === 'dots' && (
                        <circle
                            cx="1.5"
                            cy="1.5"
                            r="1.1"
                            fill="currentColor"
                            opacity="0.55"
                        />
                    )}
                    {pattern === 'grid' && (
                        <path
                            d={`M${size} 0H0V${size}`}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1"
                            opacity="0.35"
                        />
                    )}
                    {pattern === 'hatch' && (
                        <path
                            d={`M0 ${size}L${size} 0`}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1"
                            opacity="0.3"
                        />
                    )}
                </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#${id})`} />
        </svg>
    );
}

/** Circuit traces: right-angled paths with a few vias, in viewBox units. */
const TRACES = [
    'M0 60 H140 L170 90 H320 L350 60 H560',
    'M40 140 H210 L240 170 H420 L450 140 H600',
    'M0 230 H90 L120 200 H300 L330 230 H520',
    'M120 300 H260 L290 270 H470 L500 300 H600',
    'M60 20 V80 M260 170 V250 M470 140 V60 M380 300 V230',
];

const VIAS: Array<[number, number]> = [
    [140, 60],
    [320, 90],
    [210, 140],
    [420, 170],
    [120, 200],
    [300, 200],
    [260, 300],
    [470, 270],
    [560, 60],
    [520, 230],
];

/**
 * Thin circuit traces with a few vias; brand-blue pulses run along some of
 * them. Quiet by design: lines use the grid colour and fade toward `fade`.
 * Pulses stop for people who prefer reduced motion.
 */
export function CircuitBackdrop({
    fade = 'right',
    pulses = true,
    className,
}: {
    fade?: 'right' | 'left' | 'center';
    pulses?: boolean;
    className?: string;
}) {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 600 320"
            preserveAspectRatio="xMidYMid slice"
            className={cn(
                'pointer-events-none absolute inset-0 h-full w-full',
                fade === 'right'
                    ? 'mask-fade-right'
                    : fade === 'left'
                      ? 'mask-fade-left'
                      : 'mask-fade-center',
                className,
            )}
        >
            <g
                fill="none"
                stroke="var(--grid-line-strong)"
                strokeWidth="1"
                opacity="0.55"
            >
                {TRACES.map((d) => (
                    <path key={d} d={d} />
                ))}
            </g>
            <g fill="var(--bg)" stroke="var(--grid-line-strong)">
                {VIAS.map(([x, y]) => (
                    <circle key={`${x}-${y}`} cx={x} cy={y} r="3" />
                ))}
            </g>
            {pulses && (
                <g
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                >
                    {TRACES.slice(0, 4).map((d, index) => (
                        <path
                            key={d}
                            d={d}
                            pathLength={600}
                            strokeDasharray="36 564"
                            className="animate-trace"
                            style={
                                {
                                    '--trace-duration': `${6 + index * 1.7}s`,
                                    '--trace-delay': `${index * -2.3}s`,
                                } as CSSProperties
                            }
                        />
                    ))}
                </g>
            )}
        </svg>
    );
}

/**
 * Concentric rings around a point, like a radar: a calm accent behind a
 * heading or an empty state. `at` places the centre (percentages).
 */
export function RingsBackdrop({
    at = [85, 50],
    rings = 6,
    className,
}: {
    at?: [number, number];
    rings?: number;
    className?: string;
}) {
    return (
        <svg
            aria-hidden="true"
            className={cn(
                'pointer-events-none absolute inset-0 h-full w-full',
                className,
            )}
        >
            <g fill="none" stroke="var(--grid-line-strong)">
                {Array.from({ length: rings }, (_, index) => (
                    <circle
                        key={index}
                        cx={`${at[0]}%`}
                        cy={`${at[1]}%`}
                        r={48 + index * 44}
                        opacity={0.6 - index * (0.5 / rings)}
                        strokeDasharray={index % 2 ? '2 6' : undefined}
                    />
                ))}
            </g>
            <circle
                cx={`${at[0]}%`}
                cy={`${at[1]}%`}
                r="4"
                fill="var(--brand)"
                className="animate-soft-ping origin-center"
                style={{ transformBox: 'fill-box' }}
            />
            <circle
                cx={`${at[0]}%`}
                cy={`${at[1]}%`}
                r="3"
                fill="var(--brand)"
            />
        </svg>
    );
}
