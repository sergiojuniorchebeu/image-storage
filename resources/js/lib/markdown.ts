/**
 * Turns rendered documentation into Markdown. Components opt in with
 * data attributes:
 *   data-md="code"      + data-md-snippets (JSON [{label, code}]) [+ data-md-title]
 *   data-md="endpoint"  + data-md-method / data-md-path / data-md-auth
 *   data-md="callout"   + data-md-tone (info | warning)
 *   data-md-skip        ignored (buttons, decorations)
 */

const LANGUAGES: Array<[RegExp, string]> = [
    [/curl|terminal|bash|\.env|url/i, 'bash'],
    [/flutter|dart/i, 'dart'],
    [/php|laravel/i, 'php'],
    [/javascript|js|node/i, 'js'],
    [/json|réponse|response/i, 'json'],
    [/sql/i, 'sql'],
];

function language(label: string, code: string): string {
    const match = LANGUAGES.find(([pattern]) => pattern.test(label));
    if (match) return match[1];

    return code.trimStart().startsWith('{') || code.trimStart().startsWith('[')
        ? 'json'
        : '';
}

function absolute(href: string): string {
    try {
        return new URL(href, window.location.href).toString();
    } catch {
        return href;
    }
}

function inline(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE)
        return (node.textContent ?? '').replace(/\s+/g, ' ');
    if (!(node instanceof HTMLElement) || node.hasAttribute('data-md-skip'))
        return '';

    const inner = () => Array.from(node.childNodes).map(inline).join('');

    switch (node.tagName) {
        case 'CODE':
            return `\`${node.textContent ?? ''}\``;
        case 'STRONG':
        case 'B':
            return `**${inner().trim()}**`;
        case 'EM':
        case 'I':
            return `*${inner().trim()}*`;
        case 'A':
            return `[${inner().trim()}](${absolute(node.getAttribute('href') ?? '')})`;
        case 'BR':
            return '\n';
        default:
            return inner();
    }
}

function table(element: HTMLTableElement): string {
    const rows = Array.from(element.querySelectorAll('tr')).map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((cell) =>
            inline(cell).trim().replace(/\|/g, '\\|'),
        ),
    );
    if (rows.length === 0) return '';

    const [head, ...body] = rows;

    return [
        `| ${head.join(' | ')} |`,
        `| ${head.map(() => '---').join(' | ')} |`,
        ...body.map((r) => `| ${r.join(' | ')} |`),
    ].join('\n');
}

function block(element: Element): string[] {
    if (
        !(element instanceof HTMLElement) ||
        element.hasAttribute('data-md-skip')
    )
        return [];

    switch (element.dataset.md) {
        case 'code': {
            const snippets = JSON.parse(
                element.dataset.mdSnippets ?? '[]',
            ) as Array<{ label: string; code: string }>;
            const title = element.dataset.mdTitle;

            return snippets.map((snippet) => {
                const caption =
                    snippets.length > 1 || title
                        ? `**${title ?? snippet.label}**\n\n`
                        : '';

                return `${caption}\`\`\`${language(snippet.label, snippet.code)}\n${snippet.code.trimEnd()}\n\`\`\``;
            });
        }
        case 'endpoint':
            return [
                `- \`${element.dataset.mdMethod} ${element.dataset.mdPath}\` — clé ${element.dataset.mdAuth === 'secret' ? 'secrète (sk_live)' : 'publique (pk_live)'}`,
            ];
        case 'callout': {
            const label =
                element.dataset.mdTone === 'warning' ? 'Attention' : 'Note';

            return [`> **${label} :** ${inline(element).trim()}`];
        }
    }

    switch (element.tagName) {
        case 'H1':
            return [`# ${inline(element).trim()}`];
        case 'H2':
            return [`## ${inline(element).trim()}`];
        case 'H3':
            return [`### ${inline(element).trim()}`];
        case 'H4':
            return [`#### ${inline(element).trim()}`];
        case 'P': {
            const text = inline(element).trim();

            return text ? [text] : [];
        }
        case 'UL':
        case 'OL': {
            const ordered = element.tagName === 'OL';
            const items = Array.from(element.children).map(
                (li, index) =>
                    `${ordered ? `${index + 1}.` : '-'} ${inline(li).trim()}`,
            );

            return [items.join('\n')];
        }
        case 'TABLE':
            return [table(element as HTMLTableElement)];
        case 'A': {
            // Card-like links: "Title — description".
            const parts = Array.from(element.children)
                .map((child) => inline(child).trim())
                .filter(Boolean);
            const text =
                parts.length > 1
                    ? `${parts[0]} — ${parts.slice(1).join(' ')}`
                    : inline(element).trim();

            return [
                `- [${parts[0] ?? text}](${absolute(element.getAttribute('href') ?? '')})${parts.length > 1 ? ` — ${parts.slice(1).join(' ')}` : ''}`,
            ];
        }
        default:
            return Array.from(element.children).flatMap(block);
    }
}

/** Markdown for one or several rendered elements, blocks separated by blank lines. */
export function toMarkdown(...elements: Array<Element | null>): string {
    const blocks = elements
        .filter((element): element is Element => element !== null)
        .flatMap(block);

    // Consecutive one-line bullets (endpoints, link cards) form one tight list.
    return blocks
        .reduce<string[]>((merged, current) => {
            const previous = merged[merged.length - 1];
            const isBullet = (text?: string) =>
                text !== undefined &&
                text.startsWith('- ') &&
                !text.includes('\n');
            if (
                isBullet(current) &&
                previous !== undefined &&
                previous.split('\n').every((line) => isBullet(line))
            ) {
                merged[merged.length - 1] = `${previous}\n${current}`;
            } else {
                merged.push(current);
            }

            return merged;
        }, [])
        .join('\n\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
