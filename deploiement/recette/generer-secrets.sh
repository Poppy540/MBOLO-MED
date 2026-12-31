#!/usr/bin/env bash
# Secrets de la recette (données FICTIVES) : tirés au hasard au premier lancement, écrits HORS du
# dépôt, jamais journalisés ni suivis par Git.
#   bash deploiement/recette/generer-secrets.sh <dossier hors du dépôt> [domaine]
# Puis : MBOLO_RECETTE_SECRETS=<dossier> docker compose -f deploiement/recette/docker-compose.yml up -d
# Le dossier reçoit un fichier d'environnement par conteneur, avec ses seuls secrets (droits 600),
# la configuration du stockage S3, et le certificat HTTPS du proxy pour le domaine (par défaut
# mbolo-recette.localhost) : une autorité de recette (ca.pem, publique, à importer dans les
# navigateurs de test) et le certificat de patient., pro., auth. et visio.<domaine>.
# Il reçoit aussi la clé des sauvegardes chiffrées (sauvegarde.cle, sauvegarder.sh), à garder en
# lieu sûr À PART des sauvegardes.
# Rien n'est jamais écrasé : un dossier existant est seulement complété (certificat, clé des
# sauvegardes) ; changer un secret ou le domaine (rotation) se fait à la main.
set -euo pipefail

DOSSIER="${1:-}"
DOMAINE="${2:-mbolo-recette.localhost}"
if [[ -z "$DOSSIER" ]]; then
  echo "Usage : $0 <dossier hors du dépôt> [domaine]" >&2
  exit 1
fi
RACINE="$(git -C "$(dirname "$0")" rev-parse --show-toplevel 2>/dev/null || true)"
CIBLE="$(realpath -m "$DOSSIER")"
if [[ -n "$RACINE" && "$CIBLE/" == "$RACINE/"* ]]; then
  echo "Refusé : le dossier des secrets doit être hors du dépôt." >&2
  exit 1
fi
if [[ ! "$DOMAINE" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]]; then
  echo "Refusé : domaine invalide ($DOMAINE)." >&2
  exit 1
fi
SECRETS_PRESENTS=0
CERTIFICAT_PRESENT=0
CLE_SAUVEGARDE_PRESENTE=0
[[ -e "$CIBLE/postgres.env" ]] && SECRETS_PRESENTS=1
[[ -e "$CIBLE/recette.crt" ]] && CERTIFICAT_PRESENT=1
[[ -e "$CIBLE/sauvegarde.cle" ]] && CLE_SAUVEGARDE_PRESENTE=1
if [[ $SECRETS_PRESENTS == 1 && $CERTIFICAT_PRESENT == 1 && $CLE_SAUVEGARDE_PRESENTE == 1 ]]; then
  echo "Refusé : secrets, certificat et clé des sauvegardes existent déjà dans $CIBLE (rien n'est écrasé)." >&2
  exit 1
fi

umask 077
mkdir -p "$CIBLE"
chmod 700 "$CIBLE"
TRAVAIL="$(mktemp -d)"
trap 'rm -f "$TRAVAIL"/* && rmdir "$TRAVAIL"' EXIT

hex() { openssl rand -hex "$1"; }

if [[ $SECRETS_PRESENTS == 0 ]]; then

MDP_POSTGRES="$(hex 24)"
MDP_MIGRATION="$(hex 24)"
MDP_INVITATIONS="$(hex 24)"
MDP_DOCUMENTS="$(hex 24)"
MDP_PAIEMENT="$(hex 24)"
MDP_KEYCLOAK="$(hex 24)"
MDP_UNLEASH="$(hex 24)"
MDP_HAPI="$(hex 24)"
MDP_ADMIN_KEYCLOAK="$(hex 24)"
JETON_ADMIN_UNLEASH="*:*.$(hex 24)"
JETON_UNLEASH="default:development.$(hex 24)"
CLE_LIVEKIT="mbolo-recette-$(hex 6)"
SECRET_LIVEKIT="$(hex 32)"
CLE_S3="$(hex 10)"
SECRET_S3="$(hex 20)"
CLE_EMPREINTE="$(hex 24)"
CLE_MAITRE="$(openssl rand -base64 32)"
SIGNATURE_PAIEMENT="$(hex 32)"

BASE="postgres:5432/mbolo"

# Comptes de service (private_key_jwt, ADR-0016) : une paire RSA par service ; Keycloak reçoit le
# certificat (public), le service sa clé privée. Certificat autosigné valable 1 an.
declare -A CERTIFICAT CLE
for P in IDENTITE TELECONSULTATION NOTIFICATIONS CONSULTATION DOCUMENTS INVITATIONS; do
  NOM="mbolo-$(echo "$P" | tr '[:upper:]' '[:lower:]')-service"
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=$NOM [FICTIF recette]" \
    -keyout "$TRAVAIL/cle" -out "$TRAVAIL/certificat" 2> /dev/null
  CERTIFICAT[$P]="$(openssl x509 -in "$TRAVAIL/certificat" -outform DER | base64 -w0)"
  CLE[$P]="$(base64 -w0 < "$TRAVAIL/cle")"
done

ecrire() { # ecrire <fichier> <ligne>... : un fichier d'environnement, droits 600.
  local f="$CIBLE/$1"
  shift
  printf '%s\n' "$@" > "$f"
  chmod 600 "$f"
}

ecrire postgres.env \
  "POSTGRES_PASSWORD=$MDP_POSTGRES" \
  "MDP_MIGRATION=$MDP_MIGRATION" \
  "MDP_INVITATIONS=$MDP_INVITATIONS" \
  "MDP_DOCUMENTS=$MDP_DOCUMENTS" \
  "MDP_PAIEMENT=$MDP_PAIEMENT" \
  "MDP_KEYCLOAK=$MDP_KEYCLOAK" \
  "MDP_UNLEASH=$MDP_UNLEASH" \
  "MDP_HAPI=$MDP_HAPI"
ecrire keycloak.env \
  "KC_BOOTSTRAP_ADMIN_PASSWORD=$MDP_ADMIN_KEYCLOAK" \
  "KC_DB_PASSWORD=$MDP_KEYCLOAK" \
  "IDENTITE_SERVICE_CERTIFICAT=${CERTIFICAT[IDENTITE]}" \
  "TELECONSULTATION_SERVICE_CERTIFICAT=${CERTIFICAT[TELECONSULTATION]}" \
  "NOTIFICATIONS_SERVICE_CERTIFICAT=${CERTIFICAT[NOTIFICATIONS]}" \
  "CONSULTATION_SERVICE_CERTIFICAT=${CERTIFICAT[CONSULTATION]}" \
  "DOCUMENTS_SERVICE_CERTIFICAT=${CERTIFICAT[DOCUMENTS]}" \
  "INVITATIONS_SERVICE_CERTIFICAT=${CERTIFICAT[INVITATIONS]}"
ecrire unleash.env \
  "DATABASE_PASSWORD=$MDP_UNLEASH" \
  "INIT_ADMIN_API_TOKENS=$JETON_ADMIN_UNLEASH" \
  "INIT_BACKEND_API_TOKENS=$JETON_UNLEASH"
ecrire hapi.env "SPRING_DATASOURCE_PASSWORD=$MDP_HAPI"
ecrire livekit.env "LIVEKIT_KEYS=$CLE_LIVEKIT: $SECRET_LIVEKIT"
ecrire identite.env \
  "IDENTITE_SERVICE_CLE_PRIVEE=${CLE[IDENTITE]}" \
  "UNLEASH_BACKEND_TOKEN=$JETON_UNLEASH"
ecrire teleconsultation.env \
  "TELECONSULTATION_SERVICE_CLE_PRIVEE=${CLE[TELECONSULTATION]}" \
  "WEBRTC_API_KEY=$CLE_LIVEKIT" \
  "WEBRTC_API_SECRET=$SECRET_LIVEKIT" \
  "UNLEASH_BACKEND_TOKEN=$JETON_UNLEASH"
ecrire consultation.env \
  "CONSULTATION_SERVICE_CLE_PRIVEE=${CLE[CONSULTATION]}" \
  "UNLEASH_BACKEND_TOKEN=$JETON_UNLEASH"
ecrire notifications.env "NOTIFICATIONS_SERVICE_CLE_PRIVEE=${CLE[NOTIFICATIONS]}"
ecrire invitations.env \
  "INVITATIONS_SERVICE_CLE_PRIVEE=${CLE[INVITATIONS]}" \
  "INVITATIONS_DATABASE_URL=postgres://mbolo_invitations:$MDP_INVITATIONS@$BASE" \
  "INVITATIONS_MIGRATION_DATABASE_URL=postgres://mbolo_migration:$MDP_MIGRATION@$BASE" \
  "INVITATIONS_CLE_EMPREINTE=$CLE_EMPREINTE" \
  "UNLEASH_BACKEND_TOKEN=$JETON_UNLEASH"
ecrire documents.env \
  "DOCUMENTS_SERVICE_CLE_PRIVEE=${CLE[DOCUMENTS]}" \
  "DOCUMENTS_DATABASE_URL=postgres://mbolo_documents:$MDP_DOCUMENTS@$BASE" \
  "DOCUMENTS_MIGRATION_DATABASE_URL=postgres://mbolo_migration:$MDP_MIGRATION@$BASE" \
  "DOCUMENTS_CLE_MAITRE=$CLE_MAITRE" \
  "STORAGE_ACCESS_KEY_ID=$CLE_S3" \
  "STORAGE_SECRET_ACCESS_KEY=$SECRET_S3" \
  "UNLEASH_BACKEND_TOKEN=$JETON_UNLEASH"
ecrire paiement.env \
  "PAIEMENT_DATABASE_URL=postgres://mbolo_paiement:$MDP_PAIEMENT@$BASE" \
  "PAIEMENT_MIGRATION_DATABASE_URL=postgres://mbolo_migration:$MDP_MIGRATION@$BASE" \
  "MOBILE_MONEY_WEBHOOK_SIGNING_SECRET=$SIGNATURE_PAIEMENT" \
  "UNLEASH_BACKEND_TOKEN=$JETON_UNLEASH"

# Stockage S3 (SeaweedFS) : une seule identité, celle du service documents.
printf '{"identities":[{"name":"mbolo-documents","credentials":[{"accessKey":"%s","secretKey":"%s"}],"actions":["Read","Write","List","Tagging","Admin"]}]}\n' \
  "$CLE_S3" "$SECRET_S3" > "$CIBLE/s3.json"
# Lu par le conteneur S3 (montage en lecture seule) ; le dossier, lui, reste en 700.
chmod 644 "$CIBLE/s3.json"

fi

# Certificat HTTPS du proxy (étape 3) : autorité de recette (10 ans) et certificat du domaine
# (1 an). La clé de l'autorité ne sert qu'à signer ici et n'est pas gardée.
if [[ $CERTIFICAT_PRESENT == 0 ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=Autorite de recette Mbolo Sante [FICTIF]" \
    -keyout "$TRAVAIL/ca.key" -out "$CIBLE/ca.pem" 2> /dev/null
  printf 'subjectAltName=DNS:patient.%s,DNS:pro.%s,DNS:auth.%s,DNS:visio.%s\nextendedKeyUsage=serverAuth\n' \
    "$DOMAINE" "$DOMAINE" "$DOMAINE" "$DOMAINE" > "$TRAVAIL/ext"
  openssl req -newkey rsa:2048 -nodes -subj "/CN=auth.$DOMAINE" \
    -keyout "$CIBLE/recette.key" -out "$TRAVAIL/csr" 2> /dev/null
  openssl x509 -req -in "$TRAVAIL/csr" -CA "$CIBLE/ca.pem" -CAkey "$TRAVAIL/ca.key" -CAcreateserial \
    -CAserial "$TRAVAIL/serial" -days 365 -extfile "$TRAVAIL/ext" -out "$CIBLE/recette.crt" 2> /dev/null
  printf '%s\n' "$DOMAINE" > "$CIBLE/domaine"
  chmod 600 "$CIBLE/recette.key"
  # Publics : lus par le proxy et par les services (NODE_EXTRA_CA_CERTS) ; le dossier reste en 700.
  chmod 644 "$CIBLE/ca.pem" "$CIBLE/recette.crt" "$CIBLE/domaine"
fi

# Clé des sauvegardes chiffrées (phrase de passe de 64 caractères hexadécimaux, sauvegarder.sh).
if [[ $CLE_SAUVEGARDE_PRESENTE == 0 ]]; then
  hex 32 > "$CIBLE/sauvegarde.cle"
  chmod 600 "$CIBLE/sauvegarde.cle"
fi

echo "Secrets de la recette écrits dans $CIBLE (hors du dépôt, droits 600), domaine $(cat "$CIBLE/domaine" 2>/dev/null || echo "$DOMAINE")."
echo "Mot de passe administrateur Keycloak : dans keycloak.env (KC_BOOTSTRAP_ADMIN_PASSWORD)."
