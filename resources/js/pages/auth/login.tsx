import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { AuthLayout } from '@/layouts/auth-layout';
import { Head, Link, useForm } from '@inertiajs/react';
import type { FormEventHandler } from 'react';

export default function Login() {
    const { data, setData, post, processing, errors } = useForm({
        email: '',
        password: '',
        remember: false,
    });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post('/login');
    };

    return (
        <AuthLayout
            title="Bon retour"
            description="Connectez-vous à votre console Cloudbase."
            footer={
                <>
                    Pas encore de compte ?{' '}
                    <Link
                        href="/register"
                        className="text-fg font-medium underline-offset-4 hover:underline"
                    >
                        Créer un compte
                    </Link>
                </>
            }
        >
            <Head title="Connexion" />

            <form onSubmit={submit} className="flex flex-col gap-4">
                <TextField
                    label="E-mail"
                    type="email"
                    name="email"
                    placeholder="vous@exemple.com"
                    autoComplete="email"
                    autoFocus
                    value={data.email}
                    error={errors.email}
                    onChange={(e) => setData('email', e.target.value)}
                />
                <TextField
                    label="Mot de passe"
                    type="password"
                    name="password"
                    placeholder="••••••••"
                    autoComplete="current-password"
                    value={data.password}
                    error={errors.password}
                    onChange={(e) => setData('password', e.target.value)}
                />
                <label className="text-fg-muted flex items-center gap-2 text-[13px]">
                    <input
                        type="checkbox"
                        checked={data.remember}
                        onChange={(e) => setData('remember', e.target.checked)}
                        className="border-line-strong accent-brand h-4 w-4 rounded"
                    />
                    Rester connecté
                </label>
                <Button
                    type="submit"
                    size="lg"
                    disabled={processing}
                    className="mt-2 w-full"
                >
                    {processing ? 'Connexion…' : 'Se connecter'}
                </Button>
            </form>
        </AuthLayout>
    );
}
