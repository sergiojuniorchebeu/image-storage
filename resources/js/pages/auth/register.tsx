import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { AuthLayout } from '@/layouts/auth-layout';
import { Head, Link, useForm } from '@inertiajs/react';
import type { FormEventHandler } from 'react';

export default function Register() {
    const { data, setData, post, processing, errors } = useForm({
        name: '',
        email: '',
        password: '',
        password_confirmation: '',
    });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post('/register');
    };

    return (
        <AuthLayout
            title="Créer votre compte"
            description="Un projet gratuit est créé automatiquement : Storage, Database et Auth inclus."
            footer={
                <>
                    Déjà un compte ?{' '}
                    <Link
                        href="/login"
                        className="text-fg font-medium underline-offset-4 hover:underline"
                    >
                        Se connecter
                    </Link>
                </>
            }
        >
            <Head title="Créer un compte" />

            <form onSubmit={submit} className="flex flex-col gap-4">
                <TextField
                    label="Nom complet"
                    name="name"
                    placeholder="Ada Lovelace"
                    autoComplete="name"
                    autoFocus
                    value={data.name}
                    error={errors.name}
                    onChange={(e) => setData('name', e.target.value)}
                />
                <TextField
                    label="E-mail"
                    type="email"
                    name="email"
                    placeholder="vous@exemple.com"
                    autoComplete="email"
                    value={data.email}
                    error={errors.email}
                    onChange={(e) => setData('email', e.target.value)}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                        label="Mot de passe"
                        type="password"
                        name="password"
                        placeholder="8 caractères min."
                        autoComplete="new-password"
                        value={data.password}
                        error={errors.password}
                        onChange={(e) => setData('password', e.target.value)}
                    />
                    <TextField
                        label="Confirmation"
                        type="password"
                        name="password_confirmation"
                        placeholder="Répétez-le"
                        autoComplete="new-password"
                        value={data.password_confirmation}
                        error={errors.password_confirmation}
                        onChange={(e) =>
                            setData('password_confirmation', e.target.value)
                        }
                    />
                </div>
                <Button
                    type="submit"
                    size="lg"
                    disabled={processing}
                    className="mt-2 w-full"
                >
                    {processing ? 'Création du projet…' : 'Créer mon compte'}
                </Button>
            </form>
        </AuthLayout>
    );
}
