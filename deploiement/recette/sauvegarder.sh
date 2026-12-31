#!/usr/bin/env bash
# Sauvegarde chiffrée de la recette (données FICTIVES), par une personne habilitée :
#   bash deploiement/recette/sauvegarder.sh <dossier des sauvegardes>
# Contenu : les 4 bases PostgreSQL (services, Keycloak, Unleash, dossier FHIR), au format de
# pg_dump, et le stockage S3 (documents déjà chiffrés par enveloppe), avec les empreintes SHA-256
# de chaque pièce. L'ensemble est chiffré par GnuPG (AES-256) avec la clé sauvegarde.cle du dossier
# des secrets : la clé reste À PART des sauvegardes. Les secrets eux-mêmes ne sont PAS dans la
# sauvegarde : sans eux (dont la clé maître des documents), elle ne suffit pas à lire les documents.
# Le stockage S3 est arrêté le temps de sa copie (quelques secondes), pour une copie cohérente.
set -euo pipefail

: "${MBOLO_RECETTE_SECRETS:?Définir MBOLO_RECETTE_SECRETS (dossier de generer-secrets.sh)}"
DESTINATION="${1:-}"
if [[ -z "$DESTINATION" ]]; then
  echo "Usage : $0 <dossier des sauvegardes>" >&2
  exit 1
fi
CLE="$MBOLO_RECETTE_SECRETS/sauvegarde.cle"
if [[ ! -s "$CLE" ]]; then
  echo "Clé des sauvegardes absente : relancer generer-secrets.sh sur le dossier des secrets." >&2
  exit 1
fi
command -v gpg > /dev/null || { echo "GnuPG (gpg) est nécessaire." >&2; exit 1; }

umask 077
mkdir -p "$DESTINATION"
DESTINATION="$(realpath "$DESTINATION")"
cd "$(dirname "$0")"
COMPOSE=(docker compose -f docker-compose.yml)
TRAVAIL="$(mktemp -d)"
trap 'find "$TRAVAIL" -mindepth 1 -delete; rmdir "$TRAVAIL"' EXIT
mkdir "$TRAVAIL/sauvegarde" "$TRAVAIL/gpg"

# Bases : un fichier par base, lu par le superutilisateur sur le socket local du conteneur.
for BASE in mbolo keycloak unleash hapi; do
  "${COMPOSE[@]}" exec -T postgres pg_dump -U postgres -Fc "$BASE" > "$TRAVAIL/sauvegarde/$BASE.dump"
done

# Stockage S3 : arrêt bref, copie du volume par un conteneur éphémère, redémarrage.
"${COMPOSE[@]}" stop s3 > /dev/null
"${COMPOSE[@]}" run --rm --no-deps -T --entrypoint tar s3 -C /data -cf - . > "$TRAVAIL/sauvegarde/s3.tar"
"${COMPOSE[@]}" start s3 > /dev/null

(cd "$TRAVAIL/sauvegarde" && sha256sum ./*.dump s3.tar > EMPREINTES.sha256)
printf 'mbolo-recette %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$TRAVAIL/sauvegarde/VERSION"

NOM="mbolo-recette-$(date -u +%Y%m%d-%H%M%S).tar.gpg"
tar -C "$TRAVAIL" -cf - sauvegarde \
  | gpg --homedir "$TRAVAIL/gpg" --batch --quiet --pinentry-mode loopback \
      --passphrase-file "$CLE" --symmetric --cipher-algo AES256 -o "$DESTINATION/$NOM"
echo "Sauvegarde chiffrée : $DESTINATION/$NOM"
