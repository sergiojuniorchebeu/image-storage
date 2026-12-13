## 0.13.0

- Temps réel : `collection(nom).watch()` (chaque changement) et
  `collection(nom).snapshots()` (la liste à jour), filtrés par les règles de
  lecture, avec reconnexion et reprise automatiques.

## 0.12.0

- Fonctions : `functions.invoke(name, body:, method:, path:, query:)`, avec la
  session courante ; nouveaux codes `function_error`, `function_timeout`.

## 0.11.0

- Rôles : `roles` et `hasRole()` sur le client, `CloudbaseSession.roles`.
- Package renommé `cloudbase_sdk` (import `package:cloudbase_sdk/cloudbase_sdk.dart`).

## 0.10.0

- Gestion du compte : `updateProfile`, `changePassword`, `requestEmailChange`,
  `confirmEmailChange`, `deleteAccount`.
- Nouveau code d’erreur `account_disabled`.

## 0.9.0

- Une seule clé projet : `CloudbaseClient(baseUrl:, projectKey:)` et
  `CloudbaseClient.fromEnvironment()`.
- La session est gardée par le client (`currentSession`) : plus besoin de la passer
  à chaque appel.
- `project()` : nom du projet et services actifs.

## 0.8.0

- Database (`collection(...)`) et Storage (`storage`) depuis l’app, selon les règles
  du projet.

## 0.7.0

- Authentication : e-mail + mot de passe, code par e-mail, Google, GitHub, passkeys.
