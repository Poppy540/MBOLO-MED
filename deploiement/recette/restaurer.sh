#!/usr/bin/env bash
# Restauration d'une sauvegarde chiffrée de la recette (données FICTIVES), par une personne
# habilitée. REMPLACE les bases et le stockage S3 actuels par ceux de la sauvegarde :
#   bash deploiement/recette/restaurer.sh <fichier .tar.gpg> --confirmer
# Étapes : déchiffrement (clé sauvegarde.cle), contrôle des empreintes SHA-256 (rien n'est touché
# si une pièce est altérée), arrêt des services, restauration des 4 bases et du stockage S3,
# redémarrage avec attente des sondes de santé. Les secrets doivent être ceux de la pile
# sauvegardée (mots de passe des rôles, clé maître des documents).
set -euo pipefail

: "${MBOLO_RECETTE_SECRETS:?Définir MBOLO_RECETTE_SECRETS (dossier de generer-secrets.sh)}"
ARCHIVE="${1:-}"
if [[ -z "$ARCHIVE" || "${2:-}" != "--confirmer" ]]; then
  echo "Usage : $0 <fichier .tar.gpg> --confirmer   (remplace les données actuelles de la recette)" >&2
  exit 1
fi
ARCHIVE="$(realpath "$ARCHIVE")"
CLE="$MBOLO_RECETTE_SECRETS/sauvegarde.cle"
command -v gpg > /dev/null || { echo "GnuPG (gpg) est nécessaire." >&2; exit 1; }

umask 077
cd "$(dirname "$0")"
COMPOSE=(docker compose -f docker-compose.yml)
TRAVAIL="$(mktemp -d)"
trap 'find "$TRAVAIL" -mindepth 1 -delete; rmdir "$TRAVAIL"' EXIT
mkdir "$TRAVAIL/gpg"

gpg --homedir "$TRAVAIL/gpg" --batch --quiet --pinentry-mode loopback \
  --passphrase-file "$CLE" -d "$ARCHIVE" | tar -C "$TRAVAIL" -xf -
(cd "$TRAVAIL/sauvegarde" && sha256sum -c --quiet EMPREINTES.sha256)
echo "Sauvegarde déchiffrée et intacte : $(cat "$TRAVAIL/sauvegarde/VERSION")"

# Tout s'arrête sauf la base ; le stockage S3 aussi, pour être remplacé.
mapfile -t SERVICES < <("${COMPOSE[@]}" config --services | grep -vx postgres)
"${COMPOSE[@]}" stop "${SERVICES[@]}" > /dev/null

# Bases : chacune supprimée puis recréée depuis la sauvegarde (propriétaire et droits compris ;
# les rôles, eux, viennent de postgres-init.sh et des secrets).
for BASE in mbolo keycloak unleash hapi; do
  "${COMPOSE[@]}" exec -T postgres pg_restore -U postgres --clean --create --if-exists \
    --exit-on-error -d postgres < "$TRAVAIL/sauvegarde/$BASE.dump"
done

# Stockage S3 : volume vidé puis rempli depuis la sauvegarde, par un conteneur éphémère.
"${COMPOSE[@]}" run --rm --no-deps -T --entrypoint sh s3 \
  -c 'find /data -mindepth 1 -delete && tar -C /data -xf -' < "$TRAVAIL/sauvegarde/s3.tar"

"${COMPOSE[@]}" up -d --wait --wait-timeout 600 > /dev/null
echo "Restauration terminée : bases et stockage remis à l'état de la sauvegarde."
