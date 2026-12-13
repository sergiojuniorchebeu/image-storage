# cloudbase-cli

Déployez les fonctions d’un projet Cloudbase et gérez ses secrets depuis un
terminal ou une CI. Le code des fonctions vit dans votre dépôt Git.

Aucune dépendance : Node 18 ou plus.

## Mise en place

1. Dans la console : **Clé projet → Clés serveur nommées → Nouvelle clé**, avec
   le droit `functions.manage`.
2. Dans votre `.env` (jamais commité) :

   ```
   CLOUDBASE_URL=https://votre-instance
   CLOUDBASE_SECRET_KEY=sk_live_…
   ```

3. `npx cloudbase init` crée :

   ```
   cloudbase.json
   functions/
     bonjour/index.ts
   ```

## Commandes

```
cloudbase functions deploy [nom…]     toutes par défaut ; les inchangées sont ignorées
cloudbase functions list
cloudbase functions logs <nom> [--limit 20]
cloudbase functions delete <nom> [--yes]
cloudbase secrets list                noms seulement, jamais les valeurs
cloudbase secrets set NOM=valeur…     ou --from-file .env.secrets
cloudbase secrets unset NOM…
```

Options : `--env-file <fichier>` (défaut `.env`), `--url`, `--key`.

## cloudbase.json

Une entrée par fonction ; tout est facultatif.

```json
{
    "functions": {
        "paiement": { "access": "user", "timeout": 20 },
        "stripe-webhook": { "access": "public" },
        "bienvenue": { "trigger": "auth.user.created" },
        "journal": { "trigger": "db.created", "collection": "commandes" },
        "rapport": { "trigger": "schedule", "schedule": "0 8 * * 1" }
    }
}
```

- `access` : `key` (défaut), `user` ou `public` (webhook) — fonctions HTTP.
- `trigger` : `db.created`, `db.updated`, `db.deleted`, `auth.user.created`,
  `auth.user.deleted`, `storage.file.uploaded`, `storage.file.deleted` ou
  `schedule`.
- `collection` : limite un déclencheur `db.*` à une collection.
- `schedule` : expression cron, à l’heure du fuseau du projet.

Une fonction tient en un fichier : `functions/<nom>/index.ts`. Les imports
`npm:`, `jsr:` et `https:` sont acceptés, pas les imports relatifs.

## En CI (GitHub Actions)

```yaml
- run: npx cloudbase functions deploy
  env:
    CLOUDBASE_URL: ${{ vars.CLOUDBASE_URL }}
    CLOUDBASE_SECRET_KEY: ${{ secrets.CLOUDBASE_SECRET_KEY }}
```
