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
| 2 | `docker-compose.yml` de recette : infrastructure et services, réseau interne, secrets générés au premier lancement (jamais suivis par Git) ; démarrage complet vérifié en CI (job « pile ») | Fait ([PR n°227](https://github.com/Poppy540/MBOLO-MED/pull/227)) |
| 3 | Proxy HTTPS unique (`web`, Caddy) : applications web, leurs API, Keycloak et LiveKit à l'adresse publique ; certificat de l'autorité de recette ou Let's Encrypt ; vérifié en CI | Fait ([PR n°228](https://github.com/Poppy540/MBOLO-MED/pull/228)) |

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
# 1. Premier lancement seulement : secrets et certificat tirés au hasard, écrits HORS du dépôt.
#    Domaine facultatif (par défaut mbolo-recette.localhost, résolu par Chrome vers la machine locale).
bash deploiement/recette/generer-secrets.sh ~/.mbolo-recette
# 2. Construction et démarrage (attente des sondes de santé).
export MBOLO_RECETTE_SECRETS=~/.mbolo-recette
docker compose -f deploiement/recette/docker-compose.yml up -d --build --wait
# 3. Navigateur : importer ~/.mbolo-recette/ca.pem comme autorité de confiance (recette seulement),
#    puis https://patient.mbolo-recette.localhost et https://pro.mbolo-recette.localhost
```

| Composant | Rôle | Accès |
|---|---|---|
| `postgres` (16) | Bases des services (un rôle d'exécution par service, `postgres-init.sh`), de Keycloak, d'Unleash et de HAPI | Réseau interne |
| `s3` (SeaweedFS) | Documents chiffrés (photos d'identité, pièces des professionnels) | Réseau interne |
| `hapi` | Dossier médical FHIR R4, sur PostgreSQL | Réseau interne (passerelle seulement) |
| `keycloak` | Royaume `mbolo` et extension Mbolo Santé (`Dockerfile.keycloak`) | Console : `http://127.0.0.1:8081` |
| `unleash` | Feature flags, tous désactivés par défaut | Console : `http://127.0.0.1:4242` |
| `web` (Caddy) | Proxy HTTPS : applications web et leurs API (`/api/<service>`), Keycloak, LiveKit (`Dockerfile.web`, `Caddyfile`) | `https://patient.`, `pro.`, `auth.`, `visio.<domaine>` sur `MBOLO_RECETTE_IP_LIAISON` |
| `livekit` | Visioconsultation, aucun enregistrement | Signalisation par `visio.<domaine>` ; médias sur `MBOLO_RECETTE_IP_LIAISON` (7881/tcp, 7882/udp) |
| 8 services | `passerelle-fhir`, `identite`, `teleconsultation`, `consultation`, `notifications`, `invitations`, `documents`, `paiement` | Réseau interne |

- **Secrets** : un fichier d'environnement par conteneur, avec ses seuls secrets ; le script refuse un
  dossier dans le dépôt et n'écrase jamais des secrets existants. Mot de passe administrateur de
  Keycloak et jeton d'administration d'Unleash : dans `keycloak.env` et `unleash.env`. Les valeurs
  restent visibles par `docker inspect` : la machine de recette est réservée aux personnes habilitées.
- **Réseau** : `interne` n'a pas d'accès à Internet. Ports publiés : 443 et 80 (proxy) et médias
  WebRTC sur `MBOLO_RECETTE_IP_LIAISON` (machine locale par défaut), consoles de Keycloak et d'Unleash
  sur la machine locale seulement (la console de Keycloak n'est pas exposée par le proxy).
  Fournisseurs simulés (SMS, paiement) : aucun message ni argent réel.
- **Adresse publique** : l'émetteur des jetons est `https://auth.<domaine>/realms/mbolo`, le même pour
  les navigateurs et les services. Sur le réseau interne, les adresses publiques mènent au proxy, et
  les services font confiance à l'autorité de recette (`NODE_EXTRA_CA_CERTS`). Le proxy pose HSTS,
  `frame-ancestors 'none'` et `Referrer-Policy` (revue ASVS n°1, C6).
- **Vrai domaine (test terrain sur téléphones)** : générer les secrets avec ce domaine
  (`generer-secrets.sh <dossier> <domaine>`), puis lancer avec `MBOLO_RECETTE_DOMAINE=<domaine>`,
  `MBOLO_RECETTE_IP_LIAISON=0.0.0.0`, `MBOLO_RECETTE_IP_PUBLIQUE=<adresse publique>` et
  `MBOLO_RECETTE_TLS=<e-mail>` (certificat Let's Encrypt ; DNS de `patient.`, `pro.`, `auth.` et
  `visio.<domaine>` vers la machine, ports 80, 443, 7881/tcp et 7882/udp ouverts). Changer de domaine
  impose de reconstruire `web` (adresses inscrites dans les applications).
- **Pays** : les applications sont construites avec les valeurs du pays test ; numéros des secours
  (`VITE_NUMEROS_SECOURS`, argument de `Dockerfile.web`) vides tant que le comité médical ne les a
  pas validés.
- **Arrêt** : `docker compose -f deploiement/recette/docker-compose.yml down` (ajouter `-v` efface les
  bases et les documents).

## Feature flags

Tous les flags sont désactivés au démarrage. `drapeaux.sh` applique les règles du catalogue
(dépendances, retour arrière en cascade) ; détail dans `docs/deploiement/flags.md` (section Recette).

```bash
export MBOLO_RECETTE_SECRETS=~/.mbolo-recette
bash deploiement/recette/drapeaux.sh declarer
bash deploiement/recette/drapeaux.sh activer teleconsultation.video --comptes <sujet Keycloak>
bash deploiement/recette/drapeaux.sh desactiver teleconsultation.video
bash deploiement/recette/drapeaux.sh etat
```

Le sujet d'un compte de test se lit dans la console de Keycloak (`http://127.0.0.1:8081`, fiche de
l'utilisateur, champ « ID »).

## Sauvegardes

`sauvegarder.sh` écrit une archive chiffrée (GnuPG, AES-256, clé `sauvegarde.cle` créée par
`generer-secrets.sh`) des 4 bases (`pg_dump`) et du stockage S3 (documents chiffrés), avec les
empreintes SHA-256 de chaque pièce. Le stockage S3 est arrêté quelques secondes pendant la copie.
`restaurer.sh` contrôle l'archive avant de toucher à quoi que ce soit, puis remplace les bases et le
stockage et redémarre la pile.

```bash
bash deploiement/recette/sauvegarder.sh ~/sauvegardes-recette
bash deploiement/recette/restaurer.sh ~/sauvegardes-recette/mbolo-recette-AAAAMMJJ-HHMMSS.tar.gpg --confirmer
```

- **Les secrets ne sont pas dans l'archive** : garder une copie du dossier `MBOLO_RECETTE_SECRETS`
  (mots de passe des rôles, clé maître des documents, `sauvegarde.cle`) dans le coffre-fort, à part
  des archives. Sans `sauvegarde.cle`, une archive est illisible ; sans la clé maître, les documents
  restaurés le sont aussi.
- La CI sauvegarde la pile, change un flag, refuse une archive altérée, restaure, puis vérifie que le
  flag a retrouvé l'état sauvegardé (job « pile »).
- Rien ici ne vise la production : RPO, RTO et sauvegardes de l'hébergeur restent à définir (skill
  `continuite-reprise`).
