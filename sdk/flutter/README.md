# cloudbase_sdk

Client Dart / Flutter pour [Cloudbase](https://github.com/sergiojuniorchebeu/image-storage) :
activez un service dans la console, mettez deux lignes dans votre `.env`, et utilisez-le.

- **Authentication** : e-mail + mot de passe, code par e-mail, Google, GitHub, passkeys,
  gestion du compte (profil, e-mail, mot de passe, suppression).
- **Database** : documents JSON, sur une base Collections ou SQL.
- **Storage** : images et PDF, avec URL publique.
- **Rôles** et **règles de sécurité** appliquées côté serveur.

## Installation

```yaml
dependencies:
  cloudbase_sdk: ^0.13.0
```

## Configuration

Dans la console, page **Clé projet** → « Copier le .env » :

```
CLOUDBASE_URL=https://api.example.com
CLOUDBASE_PROJECT_KEY=pk_live_…
```

Lancez l’app avec `flutter run --dart-define-from-file=.env`, puis :

```dart
import 'package:cloudbase_sdk/cloudbase_sdk.dart';

final cloudbase = CloudbaseClient.fromEnvironment();
```

La clé projet (`pk_live_…`) peut être embarquée dans une app : ce sont les règles de
sécurité du projet qui décident de ce que chacun peut faire. Ne mettez jamais la clé
serveur (`sk_live_…`) dans une app.

## Authentication

```dart
await cloudbase.signUp(email: 'ada@example.com', password: 'motdepasse', name: 'Ada');
await cloudbase.signIn(email: 'ada@example.com', password: 'motdepasse');

// Le client garde la session : les appels suivants sont authentifiés.
final me = await cloudbase.me();

await cloudbase.updateProfile(name: 'Ada Lovelace');
await cloudbase.deleteAccount(password: 'motdepasse'); // exigé par l’App Store
await cloudbase.signOut();
```

Code par e-mail : `requestOtp` puis `verifyOtp`. Google / GitHub : `oauthUrl` puis
`exchangeOAuthCode` (PKCE). Passkeys : `passkeyLoginOptions` puis `signInWithPasskey`.

## Database

```dart
final notes = cloudbase.collection('notes');

final note = await notes.add({'text': 'Bonjour', 'done': false});
await notes.update(note.id, {'done': true}); // fusion
final all = await notes.list();
await notes.delete(note.id);
```

### Temps réel

```dart
// La liste à jour à chaque changement (comme snapshots() de Firestore).
StreamBuilder<List<CloudbaseDocument>>(
  stream: cloudbase.collection('messages').snapshots(limit: 50),
  builder: (context, snapshot) => ListView(children: [
    for (final doc in snapshot.data ?? const []) Text(doc.data['texte'] as String),
  ]),
);

// Ou chaque changement, un par un.
cloudbase.collection('messages').watch().listen((change) {
  print('${change.type.name} ${change.id}'); // created, updated, deleted
});
```

Seuls les documents que les règles vous laissent lire arrivent. La connexion se
renouvelle seule et reprend là où elle s’était arrêtée.

## Storage

```dart
final file = await cloudbase.storage.upload(bytes: bytes, filename: 'photo.png');
print(file['url']);
```

## Fonctions

Code TypeScript exécuté côté serveur (console → Fonctions), avec vos clés tierces en
secrets :

```dart
final result = await cloudbase.functions.invoke('paiement', body: {'plan': 'pro'});
print(result['url']);
```

## Rôles

```dart
if (cloudbase.hasRole('editor')) {
  // Afficher le bouton « Publier ».
}
```

Les rôles servent à adapter l’interface ; la sécurité vient des règles du projet,
par exemple `"write": "'editor' in auth.roles"`.

## Erreurs

Chaque erreur est une `CloudbaseException` avec un `code` stable :
`invalid_credentials`, `email_not_verified`, `invalid_session`, `rules_denied`,
`rules_expired`, `account_disabled`, `too_many_requests`…

```dart
try {
  await cloudbase.collection('articles').add({'title': 'x'});
} on CloudbaseException catch (e) {
  if (e.code == 'rules_denied') showSnackBar('Action non autorisée');
}
```

Une app d’exemple complète se trouve dans [`example/`](example).
