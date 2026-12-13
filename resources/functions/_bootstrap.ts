// Cloudbase function bootstrap: loaded before the project's code. It captures
// console output, offers a Deno.serve() / Deno.env shim on Node, and talks to
// the PHP host through stdin (request) and a marker line on stdout (response).

const g = globalThis as any;

export const logs: string[] = [];

function format(args: unknown[]): string {
    return args
        .map((value) => {
            if (typeof value === 'string') return value;
            if (value instanceof Error)
                return `${value.name}: ${value.message}`;
            try {
                return JSON.stringify(value);
            } catch {
                return String(value);
            }
        })
        .join(' ');
}

for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    g.console[level] = (...args: unknown[]) => {
        if (logs.length < 200)
            logs.push(`[${level}] ${format(args)}`.slice(0, 2000));
    };
}

let served: ((request: Request, context: unknown) => unknown) | null = null;

export function servedHandler() {
    return served;
}

// Supabase-style functions call Deno.serve(handler): capture the handler
// instead of opening a port.
const serve = (first: any, second?: any) => {
    served =
        typeof first === 'function'
            ? first
            : (second ?? first?.handler ?? null);

    return {
        finished: Promise.resolve(),
        shutdown: async () => {},
        ref() {},
        unref() {},
    };
};

if (typeof g.Deno === 'undefined') {
    g.Deno = {
        serve,
        env: {
            get: (key: string) => g.process?.env?.[key],
            has: (key: string) => key in (g.process?.env ?? {}),
            toObject: () => ({ ...g.process?.env }),
        },
    };
} else {
    try {
        g.Deno.serve = serve;
    } catch {
        // Read-only on this Deno version: use `export default` instead.
    }
}

export function encode(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
}

export function decode(base64: string): Uint8Array {
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

// stdin carries one JSON line per message: the request first, then the
// host's answers to ctx.admin calls, in order.
const lines = (async function* () {
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of g.Deno?.stdin?.readable ?? g.process.stdin) {
        buffer += decoder.decode(chunk, { stream: true });
        let end: number;
        while ((end = buffer.indexOf('\n')) >= 0) {
            yield buffer.slice(0, end);
            buffer = buffer.slice(end + 1);
        }
    }
    if (buffer !== '') yield buffer;
})();

async function nextLine(): Promise<string> {
    const { value, done } = await lines.next();
    if (done) throw new Error('Canal Cloudbase fermé.');
    return value;
}

export async function readInput(): Promise<any> {
    return JSON.parse(await nextLine());
}

function writeLine(line: string): void {
    if (g.process?.stdout?.write) {
        g.process.stdout.write(line);
    } else {
        g.Deno.stdout.writeSync(new TextEncoder().encode(line));
    }
}

let calls = 0;
let pending: Promise<unknown> = Promise.resolve();

/** One admin operation, run by the host; calls are answered in order. */
function call(op: string, args: Record<string, unknown>): Promise<any> {
    const id = ++calls;
    const result = pending.then(async () => {
        writeLine(`\n@@CLOUDBASE_RPC@@${JSON.stringify({ id, op, args })}\n`);
        const answer = JSON.parse(await nextLine());
        if (answer.id !== id) throw new Error('Réponse Cloudbase inattendue.');
        if (!answer.ok) throw new Error(answer.error ?? 'Erreur Cloudbase.');
        return answer.result;
    });
    pending = result.catch(() => {});

    return result;
}

type Page = { page?: number; perPage?: number };

/** ctx.admin: full access to the project's data, rules do not apply. */
export const admin = {
    collection: (collection: string) => ({
        list: (options: Page & { owner?: string } = {}) =>
            call('db.list', { collection, ...options }),
        get: (id: string) => call('db.get', { collection, id }),
        add: (
            data: Record<string, unknown>,
            options: { owner?: string } = {},
        ) => call('db.add', { collection, data, ...options }),
        update: (id: string, data: Record<string, unknown>) =>
            call('db.update', { collection, id, data }),
        set: (id: string, data: Record<string, unknown>) =>
            call('db.set', { collection, id, data }),
        delete: (id: string) => call('db.delete', { collection, id }),
    }),
    users: {
        list: (options: Page = {}) => call('users.list', options),
        get: (uid: string) => call('users.get', { uid }),
        setRoles: (uid: string, roles: string[]) =>
            call('users.setRoles', { uid, roles }),
    },
    files: {
        list: (options: { limit?: number } = {}) => call('files.list', options),
        get: (id: number) => call('files.get', { id }),
        delete: (id: number) => call('files.delete', { id }),
        /** Stores bytes as a project file (images and PDF, same limits as apps). */
        upload: async (name: string, data: Uint8Array | ArrayBuffer | Blob | string, options: { owner?: string } = {}) => {
            const bytes =
                typeof data === 'string'
                    ? new TextEncoder().encode(data)
                    : data instanceof Uint8Array
                      ? data
                      : new Uint8Array(data instanceof Blob ? await data.arrayBuffer() : data);
            return call('files.upload', { name, data: encode(bytes), ...options });
        },
        /** A file with its content as bytes (data: Uint8Array). */
        read: async (id: number) => {
            const file = await call('files.read', { id });
            return { ...file, data: decode(file.data) };
        },
    },
};

export function writeOutput(result: unknown): never {
    const line = `\n@@CLOUDBASE_RESULT@@${JSON.stringify(result)}\n`;

    if (g.process?.stdout?.write) {
        g.process.stdout.write(line, () => g.process.exit(0));
    } else {
        g.Deno.stdout.writeSync(new TextEncoder().encode(line));
        g.Deno.exit(0);
    }

    // Keep the event loop busy until the write callback exits.
    return new Promise(() => {}) as never;
}
