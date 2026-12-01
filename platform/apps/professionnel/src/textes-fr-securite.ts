// Textes de l'écran « Sécurité » (plan d'incident, ADR-0025). Catalogue chargé avec l'écran.
import type { Catalogue } from '@mbolo/client-web';

export const frSecurite = {
  'secu.titre': 'Sécurité',
  'secu.explication':
    'Accès contestés par les patients et traces d’un compte. Rien du contenu des dossiers n’est affiché. Chaque consultation de cet écran est tracée.',
  'secu.indisponible': 'Service indisponible. Réessayez plus tard.',
  'secu.chargement': 'Chargement…',

  // Contestations
  'secu.contestations.titre': 'Accès contestés par les patients',
  'secu.contestations.aucune': 'Aucun accès contesté.',
  'secu.contestations.le': 'Signalé le {date}',
  'secu.contestations.introuvable': 'L’accès contesté est introuvable dans le journal.',
  'secu.acces.le': 'Accès du {date}',
  'secu.acces.compte': 'Compte : {compte}',
  'secu.acces.roles': 'Rôles : {roles}',
  'secu.acces.accorde': 'Accordé',
  'secu.acces.refuse': 'Refusé',
  'secu.acces.urgence': 'en urgence',
  'secu.acces.motif': 'Motif : {motif}',
  'secu.voirTraces': 'Voir les traces de ce compte',

  // Traces d'un compte
  'secu.traces.titre': 'Traces d’un compte',
  'secu.traces.compte': 'Compte (identifiant Keycloak)',
  'secu.traces.periode': 'Depuis',
  'secu.traces.uneHeure': '1 heure',
  'secu.traces.unJour': '24 heures',
  'secu.traces.uneSemaine': '7 jours',
  'secu.traces.unMois': '30 jours',
  'secu.traces.chercher': 'Chercher',
  'secu.traces.aucune': 'Aucune trace pour ce compte sur cette période.',
  'secu.traces.dossiers': {
    one: '{nombre} dossier obtenu : {liste}',
    other: '{nombre} dossiers obtenus : {liste}',
  },
  'secu.traces.aucunDossier': 'Aucun dossier obtenu sur cette période.',
  'secu.traces.liste': 'Traces du compte',
  'secu.trace.cible': 'Cible : {cible}',
  'secu.trace.source': 'Service : {source}',
} as const satisfies Catalogue;
