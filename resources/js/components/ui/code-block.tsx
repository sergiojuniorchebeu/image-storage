import { CheckIcon, CopyIcon } from '@/components/icons';
import { useCopy } from '@/components/ui/copy-button';
import { cn } from '@/lib/utils';
import { useState, type ReactNode } from 'react';

export type Snippet = { label: string; code: string };

// One pass over the source: comments, strings, then keywords/numbers/flags.
const TOKEN =
    /(\/\/[^\n]*|#[^\n!]*$|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(final|const|await|async|import|from|export|return|new|use|function|class|var|let|if|else|throw|Future|void|true|false|null|curl|fetch|public|private)\b|(\s-{1,2}[A-Za-z][\w-]*)|\b(\d+)\b/gm;

function highlight(code: string): ReactNode[] {
    const nodes: ReactNode[] = [];
    let last = 0;

    for (const match of code.matchAll(TOKEN)) {
        const index = match.index ?? 0;
        if (index > last) nodes.push(code.slice(last, index));

        const [text, comment, string, keyword, flag] = match;
        const color = comment
            ? 'text-code-comment italic'
            : string
              ? 'text-code-string'
              : keyword
                ? 'text-code-keyword'
                : flag
                  ? 'text-code-flag'
                  : 'text-code-number';

        nodes.push(
            <span key={index} className={color}>
                {text}
            </span>,
        );
        last = index + text.length;
    }

    if (last < code.length) nodes.push(code.slice(last));

    return nodes;
}

export function CodeBlock({
    code,
    label,
    snippets,
    className,
    title,
}: {
    code?: string;
    label?: string;
    snippets?: Snippet[];
    className?: string;
    title?: ReactNode;
}) {
    const tabs = snippets ?? [{ label: label ?? 'code', code: code ?? '' }];
    const [active, setActive] = useState(0);
    const { copied, copy } = useCopy();
    const current = tabs[Math.min(active, tabs.length - 1)];

    return (
        <div
            // Every tab, not just the visible one, for "Copier en Markdown".
            data-md="code"
            data-md-title={typeof title === 'string' ? title : undefined}
            data-md-snippets={JSON.stringify(tabs)}
            className={cn(
                'overflow-hidden rounded-xl border border-code-line bg-code text-code-fg',
                className,
            )}
        >
            <div className="flex items-center justify-between gap-2 border-b border-code-line pr-2 pl-1">
                <div className="flex min-w-0 items-center overflow-x-auto">
                    {title && (
                        <span className="px-3 py-2.5 text-xs font-medium text-code-muted">
                            {title}
                        </span>
                    )}
                    {tabs.map((tab, index) => (
                        <button
                            key={tab.label}
                            type="button"
                            onClick={() => setActive(index)}
                            className={cn(
                                'relative px-3 py-2.5 text-xs font-medium whitespace-nowrap transition-colors',
                                index === active
                                    ? 'text-code-fg after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-brand'
                                    : 'text-code-muted hover:text-code-fg',
                            )}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
                <button
                    type="button"
                    onClick={() => void copy(current.code)}
                    className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs text-code-muted transition-colors hover:bg-code-line hover:text-code-fg"
                >
                    {copied ? (
                        <CheckIcon size={13} className="text-success" />
                    ) : (
                        <CopyIcon size={13} />
                    )}
                    {copied ? 'Copié' : 'Copier'}
                </button>
            </div>
            <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[12.5px] leading-relaxed">
                <code>{highlight(current.code)}</code>
            </pre>
        </div>
    );
}
