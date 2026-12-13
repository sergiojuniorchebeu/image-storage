#!/usr/bin/env node
// Cloudbase CLI: functions and secrets from a terminal or a CI.
//
//   functions/<nom>/index.ts   one file per function
//   cloudbase.json             how each one runs (access, trigger, schedule…)
//   .env                       CLOUDBASE_URL and CLOUDBASE_SECRET_KEY
//
// No dependency: Node 18+ (fetch, readline).

import {
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';

const VERSION = '0.1.0';
const CONFIG = 'cloudbase.json';
const FUNCTIONS_DIR = 'functions';
const EVENTS = [
    'db.created',
    'db.updated',
    'db.deleted',
    'auth.user.created',
    'auth.user.deleted',
    'storage.file.uploaded',
    'storage.file.deleted',
    'schedule',
];

const color = (code) => (text) =>
    process.stdout.isTTY && !process.env.NO_COLOR
        ? `\x1b[${code}m${text}\x1b[0m`
        : String(text);
const green = color(32);
const red = color(31);
const dim = color(2);
const bold = color(1);

class CliError extends Error {}

// --- Arguments and settings ---------------------------------------------------

function parseArgs(argv) {
    const positional = [];
    const flags = {};
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg.startsWith('--')) {
            const [key, inline] = arg.slice(2).split(/=(.*)/s);
            const next = argv[i + 1];
            flags[key] =
                inline ??
                (next !== undefined &&
                !next.startsWith('--') &&
                ['env-file', 'from-file', 'limit', 'url', 'key'].includes(key)
                    ? argv[++i]
                    : true);
        } else if (arg === '-y') {
            flags.yes = true;
        } else if (arg === '-h') {
            flags.help = true;
        } else {
            positional.push(arg);
        }
    }

    return { positional, flags };
}

/** KEY=value lines; quotes removed; comments and blank lines skipped. */
function readEnvFile(path) {
    const values = {};
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
        const match = line.match(
            /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/,
        );
        if (!match) continue;
        let value = match[2];
        if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
        else value = value.replace(/\s+#.*$/, '');
        values[match[1]] = value;
    }

    return values;
}

function settings(flags) {
    const file = flags['env-file'] ?? '.env';
    const fromFile = existsSync(file) ? readEnvFile(file) : {};
    if (flags['env-file'] && !existsSync(file))
        throw new CliError(`Fichier introuvable : ${file}`);

    const url = (
        flags.url ??
        process.env.CLOUDBASE_URL ??
        fromFile.CLOUDBASE_URL ??
        ''
    ).replace(/\/+$/, '');
    const key =
        flags.key ??
        process.env.CLOUDBASE_SECRET_KEY ??
        fromFile.CLOUDBASE_SECRET_KEY ??
        '';
    if (!url || !key) {
        throw new CliError(
            'CLOUDBASE_URL et CLOUDBASE_SECRET_KEY sont requis (variables d’environnement ou .env).\n' +
                'Créez une clé serveur nommée avec le droit « functions.manage » : console → Clé projet → Clés serveur nommées.',
        );
    }
    if (key.startsWith('pk_live_')) {
        throw new CliError(
            'C’est la clé projet (pk_live_…) : la CLI a besoin d’une clé serveur (sk_live_…).',
        );
    }

    return { url, key };
}

// --- API -------------------------------------------------------------------------

async function api(config, method, path, body) {
    let response;
    try {
        response = await fetch(`${config.url}/api/v1/manage${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${config.key}`,
                Accept: 'application/json',
                ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
        });
    } catch (error) {
        throw new CliError(
            `Impossible de joindre ${config.url} : ${error.cause?.code ?? error.cause?.errors?.[0]?.code ?? error.cause?.message ?? error.message}`,
        );
    }

    const text = await response.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        // Not JSON: shown as is below.
    }
    if (!response.ok) {
        const details = json?.errors
            ? Object.values(json.errors).flat().join(' ')
            : '';
        throw new CliError(
            `${response.status} ${json?.message ?? text.slice(0, 200)}${details && details !== json?.message ? ` ${details}` : ''}`,
        );
    }

    return json;
}

// --- Local project -----------------------------------------------------------

function readConfig() {
    if (!existsSync(CONFIG)) return { functions: {} };
    try {
        const config = JSON.parse(readFileSync(CONFIG, 'utf8'));
        return { functions: {}, ...config };
    } catch (error) {
        throw new CliError(
            `${CONFIG} n’est pas un JSON valide : ${error.message}`,
        );
    }
}

function localFunctions() {
    if (!existsSync(FUNCTIONS_DIR)) return [];

    return readdirSync(FUNCTIONS_DIR, { withFileTypes: true })
        .filter(
            (entry) =>
                entry.isDirectory() &&
                existsSync(join(FUNCTIONS_DIR, entry.name, 'index.ts')),
        )
        .map((entry) => entry.name)
        .sort();
}

/** What PUT /manage/functions/{name} expects, from index.ts and cloudbase.json. */
function payload(name, config) {
    const file = join(FUNCTIONS_DIR, name, 'index.ts');
    if (!existsSync(file)) throw new CliError(`${file} introuvable.`);
    const code = readFileSync(file, 'utf8');

    const relative = code.match(
        /^\s*(?:import|export)\b[^'"]*from\s*['"](\.{1,2}\/[^'"]+)['"]/m,
    );
    if (relative) {
        throw new CliError(
            `${file} importe « ${relative[1]} » : une fonction tient en un fichier (les imports npm:, jsr: et https: sont acceptés).`,
        );
    }

    const settings = config.functions?.[name] ?? {};
    const trigger = settings.trigger ?? null;
    if (trigger !== null && !EVENTS.includes(trigger)) {
        throw new CliError(
            `${CONFIG} : « ${trigger} » n’est pas un déclencheur. Possibles : ${EVENTS.join(', ')}.`,
        );
    }

    return {
        code,
        access: settings.access ?? 'key',
        trigger,
        trigger_filter:
            trigger === 'schedule'
                ? (settings.schedule ?? null)
                : (settings.collection ?? null),
        timeout: settings.timeout ?? null,
    };
}

function describe(fn) {
    if (fn.trigger === 'schedule')
        return `cron ${fn.trigger_filter}${fn.next_run_at ? dim(` · prochain passage ${fn.next_run_at.slice(0, 16).replace('T', ' ')} (${fn.next_run_at.slice(19) || 'UTC'}, heure du projet)`) : ''}`;
    if (fn.trigger)
        return `${fn.trigger}${fn.trigger_filter ? ` (${fn.trigger_filter})` : ''}`;

    return `${fn.access === 'public' ? 'webhook' : fn.access === 'user' ? 'utilisateur connecté' : 'clé projet'} · ${fn.url}`;
}

async function confirm(question, flags) {
    if (flags.yes) return true;
    if (!process.stdin.isTTY)
        throw new CliError('Confirmation requise : relancez avec --yes.');
    const rl = createInterface({
        input: process.stdin,
        output: process.stdout,
    });
    const answer = await rl.question(`${question} (o/N) `);
    rl.close();

    return /^(o|oui|y|yes)$/i.test(answer.trim());
}

// --- Commands ----------------------------------------------------------------

const TEMPLATE = `// Appelée par POST /api/v1/functions/bonjour (clé projet, session si connecté).
// Déployez avec : npx cloudbase functions deploy bonjour

export default async (req: Request, ctx: any) => {
    const { name } = await req.json().catch(() => ({ name: 'inconnu' }));
    console.log('Appel par', ctx.user?.email ?? 'un visiteur');

    return Response.json({ message: \`Bonjour \${name}\` });
};
`;

function init() {
    if (!existsSync(CONFIG)) {
        writeFileSync(
            CONFIG,
            `${JSON.stringify(
                {
                    $schema:
                        'Réglages des fonctions : access (key, user, public), trigger, collection, schedule, timeout',
                    functions: { bonjour: { access: 'key' } },
                },
                null,
                4,
            )}\n`,
        );
        console.log(`${green('✓')} ${CONFIG}`);
    }
    const dir = join(FUNCTIONS_DIR, 'bonjour');
    if (!existsSync(join(dir, 'index.ts'))) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'index.ts'), TEMPLATE);
        console.log(`${green('✓')} ${join(dir, 'index.ts')}`);
    }
    console.log(`
Ajoutez à votre .env (jamais commité) :
  CLOUDBASE_URL=https://…
  CLOUDBASE_SECRET_KEY=sk_live_…   ${dim('# clé serveur nommée, droit « functions.manage »')}

Puis : ${bold('npx cloudbase functions deploy')}`);
}

async function deploy(config, names) {
    const project = readConfig();
    const all = localFunctions();
    const targets = names.length > 0 ? names : all;
    if (targets.length === 0)
        throw new CliError(
            `Aucune fonction : créez ${FUNCTIONS_DIR}/<nom>/index.ts (ou lancez « cloudbase init »).`,
        );

    let failed = 0;
    for (const name of targets) {
        try {
            const result = await api(
                config,
                'PUT',
                `/functions/${encodeURIComponent(name)}`,
                payload(name, project),
            );
            const fn = result.data;
            console.log(
                result.changed
                    ? `${green('✓')} ${bold(name)} v${fn.version} déployée ${dim(`— ${describe(fn)}`)}`
                    : `${dim('=')} ${bold(name)} v${fn.version} inchangée ${dim(`— ${describe(fn)}`)}`,
            );
        } catch (error) {
            failed++;
            console.error(`${red('✗')} ${bold(name)} : ${error.message}`);
        }
    }
    if (failed > 0)
        throw new CliError(`${failed} fonction(s) non déployée(s).`);
}

async function list(config) {
    const { data } = await api(config, 'GET', '/functions');
    if (data.length === 0) return console.log('Aucune fonction déployée.');
    const local = new Set(localFunctions());
    for (const fn of data) {
        console.log(
            `${bold(fn.name.padEnd(24))} v${String(fn.version).padEnd(4)} ${describe(fn)}${local.has(fn.name) ? '' : dim('  (absente en local)')}`,
        );
    }
}

async function remove(config, name, flags) {
    if (!name) throw new CliError('Usage : cloudbase functions delete <nom>');
    if (
        !(await confirm(
            `Supprimer « ${name} » ? Son URL cessera de répondre.`,
            flags,
        ))
    )
        return console.log('Annulé.');
    await api(config, 'DELETE', `/functions/${encodeURIComponent(name)}`);
    console.log(`${green('✓')} ${name} supprimée`);
}

async function logs(config, name, flags) {
    if (!name)
        throw new CliError(
            'Usage : cloudbase functions logs <nom> [--limit 20]',
        );
    const { data } = await api(
        config,
        'GET',
        `/functions/${encodeURIComponent(name)}/logs?limit=${Number(flags.limit) || 20}`,
    );
    if (data.length === 0) return console.log('Aucun appel pour l’instant.');
    for (const run of data.reverse()) {
        const status = run.status >= 400 ? red(run.status) : green(run.status);
        console.log(
            `${dim(new Date(run.created_at).toLocaleString('fr-FR'))} ${status} ${run.method.padEnd(6)} ${String(run.duration_ms).padStart(5)} ms  ${dim(run.caller ?? '')}`,
        );
        if (run.error) console.log(`  ${red(run.error)}`);
        for (const line of (run.logs ?? '').split('\n').filter(Boolean))
            console.log(`  ${dim(line)}`);
    }
}

async function secrets(config, action, args, flags) {
    if (action === 'list' || action === undefined) {
        const { data } = await api(config, 'GET', '/secrets');
        if (data.length === 0) return console.log('Aucun secret.');
        for (const secret of data)
            console.log(
                `${bold(secret.name.padEnd(32))} ${dim(`modifié le ${new Date(secret.updated_at).toLocaleString('fr-FR')}`)}`,
            );
        return;
    }

    if (action === 'set') {
        const pairs = flags['from-file']
            ? Object.entries(readEnvFile(flags['from-file']))
            : args.map((arg) => arg.split(/=(.*)/s).slice(0, 2));
        if (
            pairs.length === 0 ||
            pairs.some(([name, value]) => !name || value === undefined)
        ) {
            throw new CliError(
                'Usage : cloudbase secrets set NOM=valeur [NOM2=valeur…] ou --from-file .env.secrets',
            );
        }
        for (const [name, value] of pairs) {
            const { data } = await api(
                config,
                'PUT',
                `/secrets/${encodeURIComponent(name)}`,
                { value },
            );
            console.log(`${green('✓')} ${data.name}`);
        }
        return;
    }

    if (action === 'unset') {
        if (args.length === 0)
            throw new CliError('Usage : cloudbase secrets unset NOM [NOM2…]');
        for (const name of args) {
            await api(config, 'DELETE', `/secrets/${encodeURIComponent(name)}`);
            console.log(`${green('✓')} ${name.toUpperCase()} supprimé`);
        }
        return;
    }

    throw new CliError(`Action inconnue : secrets ${action}`);
}

const HELP = `${bold('cloudbase')} ${VERSION} — fonctions et secrets d’un projet Cloudbase

  cloudbase init                          crée cloudbase.json et functions/bonjour/index.ts
  cloudbase functions deploy [nom…]       déploie (toutes par défaut ; les inchangées sont ignorées)
  cloudbase functions list                fonctions déployées
  cloudbase functions logs <nom>          derniers appels et leur console  [--limit 20]
  cloudbase functions delete <nom>        supprime  [--yes]
  cloudbase secrets list                  noms des secrets (jamais les valeurs)
  cloudbase secrets set NOM=valeur…       enregistre  [--from-file .env.secrets]
  cloudbase secrets unset NOM…            supprime

Options : --env-file <fichier> (défaut .env), --url, --key
Variables : CLOUDBASE_URL, CLOUDBASE_SECRET_KEY (clé serveur nommée, droit « functions.manage »)`;

async function main() {
    const { positional, flags } = parseArgs(process.argv.slice(2));
    const [group, action, ...args] = positional;

    if (flags.version) return console.log(VERSION);
    if (flags.help || !group || group === 'help') return console.log(HELP);
    if (group === 'init') return init();

    const config = settings(flags);
    if (group === 'functions' || group === 'fn') {
        if (action === 'deploy') return deploy(config, args);
        if (action === 'list' || action === undefined) return list(config);
        if (action === 'delete') return remove(config, args[0], flags);
        if (action === 'logs') return logs(config, args[0], flags);
    }
    if (group === 'secrets') return secrets(config, action, args, flags);

    throw new CliError(
        `Commande inconnue : ${positional.join(' ')}\n\n${HELP}`,
    );
}

process.chdir(resolve(process.env.CLOUDBASE_PROJECT_DIR ?? '.'));
main().catch((error) => {
    console.error(
        red(
            error instanceof CliError
                ? error.message
                : (error.stack ?? String(error)),
        ),
    );
    process.exit(1);
});
