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

  // Couper un compte compromis
  'secu.couper.titre': 'Couper un compte compromis',
  'secu.couper.avant':
    'D’abord, désactivez le compte dans Keycloak et fermez ses sessions (plan d’incident). Sinon, il redemande un jeton et revient.',
  'secu.couper.retirer': 'Retirer des téléconsultations en cours',
  'secu.couper.fiche': 'Fiche du professionnel (attribut practitioner_id du compte)',
  'secu.couper.couper': 'Marquer le compte « coupé »',
  'secu.couper.retablir': 'Rétablir le compte',
  'secu.couper.confirmer': 'Confirmer',
  'secu.couper.annuler': 'Annuler',
  'secu.couper.retire': {
    one: 'Compte retiré de {nombre} téléconsultation en cours.',
    other: 'Compte retiré de {nombre} téléconsultations en cours.',
  },
  'secu.couper.coupe':
    'Compte coupé : le professionnel est retiré de l’annuaire et ses rendez-vous à venir sont à reprendre par l’équipe d’assistance.',
  'secu.couper.retabli': 'Compte rétabli : le professionnel revient dans l’annuaire.',
  'secu.couper.pasCoupe': 'Ce compte n’était pas coupé : rien n’a changé.',
} as const satisfies Catalogue;
