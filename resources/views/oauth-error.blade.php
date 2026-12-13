<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Connexion impossible</title>
    <style>
        :root { color-scheme: light dark; }
        body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: ui-sans-serif, system-ui, sans-serif; background: #f6f5f1; color: #141821; }
        main { max-width: 26rem; margin: 1.5rem; padding: 2rem; border: 1px solid #e9e7e1; border-radius: 1rem; background: #fff; }
        h1 { margin: 0 0 .5rem; font-size: 1.05rem; }
        p { margin: 0; color: #555c6b; font-size: .9rem; line-height: 1.5; }
        @media (prefers-color-scheme: dark) {
            body { background: #0a0c10; color: #e8ebf1; }
            main { background: #10131a; border-color: #1e232c; }
            p { color: #9ca3b2; }
        }
    </style>
</head>
<body>
    <main>
        <h1>Connexion impossible</h1>
        <p>{{ $message }}</p>
    </main>
</body>
</html>
