#!/usr/bin/env bash
# Feature flags de la recette (données FICTIVES), pour une personne habilitée :
#   bash deploiement/recette/drapeaux.sh etat
#   bash deploiement/recette/drapeaux.sh declarer              # flags du catalogue, désactivés
#   bash deploiement/recette/drapeaux.sh activer <flag> --comptes <sujet1,sujet2>
#   bash deploiement/recette/drapeaux.sh activer <flag> --pourcentage <0-100>
#   bash deploiement/recette/drapeaux.sh desactiver <flag>     # retour arrière, dépendants d'abord
# Les règles du catalogue (platform/packages/drapeaux/src/catalogue.ts) sont appliquées : un flag ne
# s'active que si ses dépendances sont actives. Chaque changement est inscrit dans le journal
# d'Unleash (console, « Event log »). Jamais en production : là, activation dans la console.
# Le jeton d'administration est lu dans unleash.env et passé par l'environnement, jamais affiché.
set -euo pipefail

: "${MBOLO_RECETTE_SECRETS:?Définir MBOLO_RECETTE_SECRETS (dossier de generer-secrets.sh)}"
JETON="$(sed -n 's/^INIT_ADMIN_API_TOKENS=//p' "$MBOLO_RECETTE_SECRETS/unleash.env")"
if [[ -z "$JETON" ]]; then
  echo "Jeton d'administration d'Unleash introuvable dans unleash.env." >&2
  exit 1
fi
cd "$(dirname "$0")"
# Conteneur éphémère sur le réseau interne, à partir de l'image d'un service qui embarque
# @mbolo/drapeaux ; aucun port ouvert, rien n'est gardé.
UNLEASH_ADMIN_TOKEN="$JETON" docker compose -f docker-compose.yml run --rm --no-deps -T \
  -e UNLEASH_ADMIN_TOKEN identite node node_modules/@mbolo/drapeaux/dist/cli-recette.js "$@"
