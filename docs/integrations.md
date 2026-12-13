# Cloudbase — intégrations

Cloudbase expose une API REST : elle fonctionne avec Flutter, Laravel, PHP, React,
Node.js, Python, Kotlin et Swift.

## Clé projet

Activez les services dans la console, puis mettez deux lignes dans le `.env` de l’app :

```
CLOUDBASE_URL=https://storage.mrsergio.dev
CLOUDBASE_PROJECT_KEY=pk_live_...
```

La clé projet (`X-Project-Key`) donne accès aux services actifs ; les règles de
sécurité de chaque service (console → Storage / Database) décident de ce que
chacun peut faire. Facultatif : `sk_live_...`, la clé serveur, donne un accès
complet sans règles et ne doit jamais être intégrée à une app.

## Flutter

Le client se trouve dans `sdk/flutter`. Lancez l’app avec
`flutter run --dart-define-from-file=.env` :

```dart
final cloudbase = CloudbaseClient.fromEnvironment();

await cloudbase.requestOtp(email: 'client@example.com');
final session = await cloudbase.verifyOtp(
  email: 'client@example.com',
  code: '123456',
);
```

## Laravel / PHP

Le client initial se trouve dans `sdk/php`. Il utilise la clé secrète et doit
être appelé depuis votre serveur Laravel :

```php
$cloudbase = new \Cloudbase\CloudbaseClient(
    baseUrl: config('services.cloudbase.url'),
    secretKey: config('services.cloudbase.secret_key'),
);

$cloudbase->requestOtp('client@example.com');
```

## CORS

Ajoutez vos domaines frontend dans `CORS_ALLOWED_ORIGINS`, séparés par des
virgules. En production, n’utilisez jamais `*` pour une API authentifiée.
