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
| 1 | Images des 8 services (`Dockerfile.service`), construites et vérifiées en CI (`.github/workflows/images-recette.yml`) | Fait ([PR n°222](https://github.com/Poppy540/MBOLO-MED/pull/222)) |
| 2 | `docker-compose.yml` de recette : infrastructure et services, réseau interne, secrets générés au premier lancement (jamais suivis par Git) ; démarrage complet vérifié en CI (job « pile ») | Cette PR |
| 3 | Applications web et Keycloak derrière un proxy unique (HTTPS, adresse publique), LiveKit joignable des navigateurs | À faire |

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

## Lancer la pile

```bash
# 1. Premier lancement seulement : secrets tirés au hasard, écrits HORS du dépôt (droits 600).
bash deploiement/recette/generer-secrets.sh ~/.mbolo-recette
# 2. Construction et démarrage (attente des sondes de santé).
export MBOLO_RECETTE_SECRETS=~/.mbolo-recette
docker compose -f deploiement/recette/docker-compose.yml up -d --build --wait
```

| Composant | Rôle | Accès |
|---|---|---|
| `postgres` (16) | Bases des services (un rôle d'exécution par service, `postgres-init.sh`), de Keycloak, d'Unleash et de HAPI | Réseau interne |
| `s3` (SeaweedFS) | Documents chiffrés (photos d'identité, pièces des professionnels) | Réseau interne |
| `hapi` | Dossier médical FHIR R4, sur PostgreSQL | Réseau interne (passerelle seulement) |
| `keycloak` | Royaume `mbolo` et extension Mbolo Santé (`Dockerfile.keycloak`) | Console : `http://127.0.0.1:8081` |
| `unleash` | Feature flags, tous désactivés par défaut | Console : `http://127.0.0.1:4242` |
| `livekit` | Visioconsultation, aucun enregistrement | Médias sur `MBOLO_RECETTE_IP_LIAISON` (machine locale par défaut) |
| 8 services | `passerelle-fhir`, `identite`, `teleconsultation`, `consultation`, `notifications`, `invitations`, `documents`, `paiement` | Réseau interne |

- **Secrets** : un fichier d'environnement par conteneur, avec ses seuls secrets ; le script refuse un
  dossier dans le dépôt et n'écrase jamais des secrets existants. Mot de passe administrateur de
  Keycloak et jeton d'administration d'Unleash : dans `keycloak.env` et `unleash.env`. Les valeurs
  restent visibles par `docker inspect` : la machine de recette est réservée aux personnes habilitées.
- **Réseau** : `interne` n'a pas d'accès à Internet ; seuls Keycloak, Unleash et LiveKit publient des
  ports, sur la machine locale. Fournisseurs simulés (SMS, paiement) : aucun message ni argent réel.
- **Limites avant l'étape 3** : l'émetteur des jetons est le nom interne `http://keycloak:8080`
  (`MBOLO_RECETTE_KEYCLOAK_URL`), donc aucun navigateur ne peut encore se connecter ; les applications
  web, le proxy HTTPS et l'adresse publique de LiveKit (`MBOLO_RECETTE_WEBRTC_URL`,
  `MBOLO_RECETTE_IP_PUBLIQUE`) arrivent à l'étape 3.
- **Arrêt** : `docker compose -f deploiement/recette/docker-compose.yml down` (ajouter `-v` efface les
  bases et les documents).
