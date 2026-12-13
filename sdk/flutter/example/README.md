# cloudbase_example

App de démo du SDK Cloudbase : inscription, connexion, notes (Database) et fichiers (Storage).

## Lancer

1. Dans la console Cloudbase, activez les services voulus (Authentication, Storage, Database).
2. Page « Clé projet » → « Copier le .env », puis collez-le dans `sdk/flutter/example/.env` :

   ```
   CLOUDBASE_URL=http://10.0.2.2:8000          # émulateur Android ; http://localhost:8000 sur iOS
   CLOUDBASE_PROJECT_KEY=pk_live_…
   ```

3. Lancez l’app comme vous voulez (`flutter run`, bouton Run de l’IDE) : le `.env`
   est embarqué dans l’app et lu au démarrage. `--dart-define-from-file=.env` reste
   possible et prend le dessus.

Le fichier `.env` doit exister pour compiler (copiez `.env.example`). L’écran
Réglages permet ensuite de changer d’URL ou de clé.

## Dans votre code

```dart
final cloudbase = CloudbaseClient.fromEnvironment();

await cloudbase.signIn(email: 'ada@example.com', password: '••••••••');
await cloudbase.collection('notes').add({'text': 'Bonjour'});
final file = await cloudbase.storage.upload(bytes: bytes, filename: 'photo.png');
```

La session est gardée par le client après la connexion ; ce que chaque utilisateur
peut faire est décidé par les règles de sécurité du projet (console → Storage / Database).
