#!/usr/bin/env bash
# Initialisation de la base PostgreSQL de la recette (données FICTIVES), au premier démarrage du
# conteneur seulement (docker-entrypoint-initdb.d). Mots de passe lus dans l'environnement
# (fichier postgres.env généré par generer-secrets.sh), jamais écrits ici.
# Comme en CI et en production (ADR-0013) : un propriétaire des schémas (migrations) et un rôle
# d'exécution par service ; une base par composant d'infrastructure (Keycloak, Unleash, HAPI FHIR).
set -euo pipefail

for v in MDP_MIGRATION MDP_INVITATIONS MDP_DOCUMENTS MDP_PAIEMENT MDP_KEYCLOAK MDP_UNLEASH MDP_HAPI; do
  if [[ -z "${!v:-}" ]]; then
    echo "postgres-init : $v manquant (relancer generer-secrets.sh)." >&2
    exit 1
  fi
done

# Les mots de passe passent par des variables psql (:'nom'), jamais par la ligne de commande SQL.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v mdp_migration="$MDP_MIGRATION" -v mdp_invitations="$MDP_INVITATIONS" \
  -v mdp_documents="$MDP_DOCUMENTS" -v mdp_paiement="$MDP_PAIEMENT" \
  -v mdp_keycloak="$MDP_KEYCLOAK" -v mdp_unleash="$MDP_UNLEASH" -v mdp_hapi="$MDP_HAPI" <<'SQL'
create role mbolo_migration login password :'mdp_migration';
create role mbolo_invitations login password :'mdp_invitations';
create role mbolo_documents login password :'mdp_documents';
create role mbolo_paiement login password :'mdp_paiement';
create database mbolo owner mbolo_migration;
create role keycloak login password :'mdp_keycloak';
create database keycloak owner keycloak;
create role unleash login password :'mdp_unleash';
create database unleash owner unleash;
create role hapi login password :'mdp_hapi';
create database hapi owner hapi;
\c mbolo
revoke create on schema public from public;
SQL
echo "postgres-init : rôles et bases de la recette créés."
