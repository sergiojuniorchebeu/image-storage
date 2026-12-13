// Entry point: the bootstrap must be imported first, so console output from
// the function's top-level code is captured too.
import {
    admin,
    decode,
    encode,
    logs,
    readInput,
    servedHandler,
    writeOutput,
} from './_bootstrap.ts';
import * as mod from './function.ts';

const input = await readInput();
const handler =
    typeof (mod as any).default === 'function'
        ? (mod as any).default
        : servedHandler();

try {
    if (!handler) {
        throw new Error(
            'Aucun handler : exportez « export default async (req, ctx) => … » ou appelez Deno.serve(handler).',
        );
    }

    const init: RequestInit = {
        method: input.method,
        headers: new Headers(input.headers),
    };
    if (input.body && !['GET', 'HEAD'].includes(input.method))
        init.body = decode(input.body);

    let response = await handler(new Request(input.url, init), {
        ...input.context,
        admin,
    });
    if (!(response instanceof Response)) {
        response = Response.json(response ?? null); // plain objects become JSON
    }

    const body = new Uint8Array(await response.arrayBuffer());
    writeOutput({
        ok: true,
        status: response.status,
        headers: [...response.headers],
        body: encode(body),
        logs,
    });
} catch (error) {
    writeOutput({
        ok: false,
        error:
            error instanceof Error
                ? `${error.name}: ${error.message}`
                : String(error),
        stack:
            error instanceof Error
                ? (error.stack ?? '').split('\n').slice(0, 6).join('\n')
                : null,
        logs,
    });
}
