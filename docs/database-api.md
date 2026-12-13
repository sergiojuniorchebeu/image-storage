# Guide API — Database

Chaque projet gratuit peut créer une base privée, limitée à 1 Mo. À la création,
choisissez `collections` pour une API de documents JSON, ou `sqlite` pour le
mode relationnel. Les données ne sont accessibles que par la clé API secrète du
projet. Les endpoints Collections ne s'appliquent pas au mode `sqlite`.

## Créer une base

```bash
curl -X POST https://storage.mrsergio.dev/api/v1/databases \
  -H "Authorization: Bearer VOTRE_CLE_API" \
  -H "Content-Type: application/json" \
  -d '{"name":"Production","engine":"collections"}'
```

## Créer une collection

```bash
curl -X POST https://storage.mrsergio.dev/api/v1/databases/UUID_BASE/collections \
  -H "Authorization: Bearer VOTRE_CLE_API" \
  -H "Content-Type: application/json" \
  -d '{"name":"Tasks"}'
```

## Ajouter et lire des données

```bash
curl -X POST https://storage.mrsergio.dev/api/v1/databases/UUID_BASE/collections/ID_COLLECTION/records \
  -H "Authorization: Bearer VOTRE_CLE_API" \
  -H "Content-Type: application/json" \
  -d '{"data":{"title":"Première tâche","done":false}}'
```

```bash
curl https://storage.mrsergio.dev/api/v1/databases/UUID_BASE/collections/ID_COLLECTION/records \
  -H "Authorization: Bearer VOTRE_CLE_API"
```
