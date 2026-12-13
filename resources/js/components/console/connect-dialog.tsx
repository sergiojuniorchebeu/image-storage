import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { CodeBlock } from '@/components/ui/code-block';
import { CopyField } from '@/components/ui/copy-button';
import { Dialog } from '@/components/ui/dialog';
import { useApiBase } from '@/lib/api';

/**
 * Supabase-style "Connect" sheet: everything a developer needs to wire an
 * app to this project, in one place.
 */
export function ConnectDialog({
    open,
    onClose,
    projectRef,
}: {
    open: boolean;
    onClose: () => void;
    projectRef: string;
}) {
    const base = useApiBase();

    const snippets = [
        {
            label: '.env',
            code: `CLOUDBASE_URL=${base}
CLOUDBASE_PROJECT_KEY=pk_live_xxxxxxxxxxxxxxxx`,
        },
        {
            label: 'Flutter',
            code: `final cloudbase = CloudbaseClient.fromEnvironment(); // URL + clé projet du .env

await cloudbase.requestOtp(email: 'client@example.com');`,
        },
        {
            label: 'JavaScript',
            code: `const res = await fetch('${base}/api/v1/db/notes/documents', {
  headers: { 'X-Project-Key': import.meta.env.VITE_CLOUDBASE_PROJECT_KEY },
});
const { data } = await res.json();`,
        },
        {
            label: 'PHP (serveur)',
            code: `$cloudbase = new CloudbaseClient(
    baseUrl: '${base}',
    secretKey: env('CLOUDBASE_SECRET_KEY'),
);`,
        },
        {
            label: 'cURL',
            code: `curl ${base}/api/v1/project \\
  -H "X-Project-Key: $CLOUDBASE_PROJECT_KEY"`,
        },
    ];

    return (
        <Dialog
            open={open}
            onClose={onClose}
            className="max-w-2xl"
            title="Connecter votre application"
            description="Configurez votre client avec l’URL du projet et une clé API."
            footer={
                <ButtonLink
                    href="/dashboard/api-keys"
                    size="sm"
                    onClick={onClose}
                >
                    Gérer les clés API
                </ButtonLink>
            }
        >
            <div className="grid gap-4 sm:grid-cols-2">
                <div>
                    <p className="text-fg-muted mb-1.5 text-xs font-medium">
                        URL du projet
                    </p>
                    <CopyField value={base} />
                </div>
                <div>
                    <p className="text-fg-muted mb-1.5 text-xs font-medium">
                        Référence
                    </p>
                    <CopyField value={projectRef} />
                </div>
            </div>
            <CodeBlock className="mt-4" snippets={snippets} />
            <p className="text-fg-subtle mt-3 flex items-center gap-2 text-xs">
                <Badge tone="warning">sk_live</Badge>
                Ne placez jamais la clé serveur dans une app mobile ou un
                navigateur.
            </p>
        </Dialog>
    );
}
