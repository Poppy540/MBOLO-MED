# Environnement de recette — Mbolo Santé

> Données **FICTIVES** uniquement. Aucun secret dans le dépôt ni dans les images. Ce n'est pas la
> production : pas de patient réel, fournisseurs simulés (SMS, paiement).

But : lancer toute la plateforme sur une seule machine, avec ses vrais composants (Keycloak, HAPI
FHIR, LiveKit, PostgreSQL, stockage S3, Unleash et les 8 services), pour :
- le **test terrain faible débit** (`docs/deploiement/test-terrain-faible-debit.md`) ;
- le **test d'intrusion externe** (après autorisation écrite) ;
- l'**exercice sur table n°1** joué sur une plateforme réelle (`docs/securite/exercice-sur-table-01.md`).

## Avancement (en 3 PR)

| Étape | Contenu | État |
|---|---|---|
| 1 | Images des 8 services (`Dockerfile.service`), construites et vérifiées en CI (`.github/workflows/images-recette.yml`) | Cette PR |
| 2 | `docker-compose.yml` de recette : infrastructure et services, réseau interne, secrets générés au premier lancement (jamais suivis par Git) | À faire |
| 3 | Applications web servies derrière un proxy unique (HTTPS), démarrage vérifié en CI | À faire |

## Images des services

Un seul Dockerfile pour les 8 services (`consultation`, `documents`, `identite`, `invitations`,
`notifications`, `paiement`, `passerelle-fhir`, `teleconsultation`) :

```bash
docker build -f deploiement/recette/Dockerfile.service --build-arg SERVICE=teleconsultation \
  -t mbolo-teleconsultation:recette .
```

- Construction : seul le service et ses paquets internes sont installés et compilés
  (`pnpm --filter "@mbolo/<service>..."`), puis `pnpm deploy --prod` ne garde que les dépendances de
  production (environ 30 à 40 Mo de code par service).
- Exécution : image Node 22 épinglée par empreinte, utilisateur `node` (non root),
  `NODE_ENV=production`, commande `node dist/main.js`. Chaque service lit sa configuration et ses
  secrets dans l'environnement, comme en CI (`platform/tests/e2e-playwright/playwright.config.ts`).
- Le contexte de construction exclut `node_modules`, `dist`, `.git`, `secrets/local`, les fichiers
  `.env` et les clés (`.dockerignore`).
- La CI construit les 8 images à chaque PR et vérifie que le code se charge, que l'utilisateur
  n'est pas root et qu'aucune clé ni fichier `.env` n'est dans l'image. Rien n'est publié.
