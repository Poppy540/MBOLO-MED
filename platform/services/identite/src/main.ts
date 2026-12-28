// Démarrage du service identité. Configuration par variables d'environnement. Le seul secret est
// la clé privée du compte de service (IDENTITE_SERVICE_CLE_PRIVEE, ADR-0016) qui donne accès au dossier via la
// passerelle : il vient du coffre-fort, jamais du dépôt.
import { drapeauxFixes, drapeauxUnleash } from '@mbolo/drapeaux';
import { creerJournal } from '@mbolo/journal-securise';
import { DepotMemoire, ServiceConsentements, type DepotConsentements } from './consentements.js';
import { DepotFhir } from './depot-fhir.js';
import { JournalAccesFhir, JournalAccesMemoire, type JournalAcces } from './journal-acces.js';
import { FichesPraticiensFhir, type FichesPraticiens } from './praticiens.js';
import { ServiceRevue } from './revue.js';
import { authentificationDepuis, creerFournisseurJeton } from './jeton-service.js';
import { creerVerificateur } from './jeton.js';
import { creerServeur } from './serveur.js';
import { exigerHttps } from './securite-http.js';

const emetteur = process.env['KEYCLOAK_ISSUER'];
const audience = process.env['IDENTITE_AUDIENCE'] ?? 'mbolo-identite-api';
const port = Number(process.env['PORT'] ?? '3001');
const env = process.env['MBOLO_ENV'] === 'prod' ? 'prod' : 'dev';
const fhir = process.env['FHIR_BASE_URL'];
const clientService = process.env['IDENTITE_SERVICE_CLIENT_ID'] ?? 'mbolo-identite-service';
const authService = authentificationDepuis(process.env, 'IDENTITE');
const unleashUrl = process.env['UNLEASH_API_URL'];
const unleashJeton = process.env['UNLEASH_BACKEND_TOKEN'];

const journal = creerJournal({ service: 'identite' });

if (!emetteur) {
  journal.erreur('KEYCLOAK_ISSUER manquant : arrêt.');
  process.exit(1);
}
if (env === 'prod') {
  // Vague 0 : pas de mise en production (hébergement HDS, revue de sécurité et avis juridique en attente).
  journal.erreur('Vague 0 : le service ne démarre pas en production.');
  process.exit(1);
}

let depot: DepotConsentements;
let journalAcces: JournalAcces;
let praticiens: FichesPraticiens | undefined;
if (fhir) {
  if (!authService) {
    journal.erreur(
      'compte de service : clé privée IDENTITE_SERVICE_CLE_PRIVEE (ou, pendant la bascule, secret IDENTITE_SERVICE_CLIENT_SECRET) manquante : accès au dossier impossible.',
    );
    process.exit(1);
  }
  const entetes = creerFournisseurJeton({
    emetteur,
    client: clientService,
    authentification: authService,
  });
  depot = new DepotFhir({ base: fhir, entetes });
  journalAcces = new JournalAccesFhir({ base: fhir, entetes });
  praticiens = new FichesPraticiensFhir({ base: fhir, entetes });
  journal.info('consentements enregistrés dans le dossier FHIR (passerelle authentifiée)');
} else {
  depot = new DepotMemoire();
  journalAcces = new JournalAccesMemoire();
  journal.avertissement('FHIR_BASE_URL absent : consentements en mémoire (perdus à l’arrêt).');
}
// Feature flags (ADR-0007) : sans Unleash, toutes les fonctions nouvelles restent désactivées.
let drapeaux;
if (unleashUrl && unleashJeton) {
  drapeaux = await drapeauxUnleash({
    url: unleashUrl,
    jeton: unleashJeton,
    application: 'identite',
    rafraichissementMs: Number(process.env['UNLEASH_REFRESH_MS'] ?? '15000'),
  });
  journal.info('feature flags servis par Unleash');
} else {
  drapeaux = await drapeauxFixes();
  journal.avertissement('Unleash non configuré : toutes les fonctions nouvelles sont désactivées.');
}

// Revue ASVS n°1 (C2) : en production, uniquement des adresses chiffrées (HTTPS, WSS).
try {
  exigerHttps(
    {
      KEYCLOAK_ISSUER: process.env['KEYCLOAK_ISSUER'],
      FHIR_BASE_URL: process.env['FHIR_BASE_URL'],
      UNLEASH_API_URL: process.env['UNLEASH_API_URL'],
    },
    process.env['MBOLO_ENV'] === 'prod',
  );
} catch (e) {
  journal.erreur('adresses non chiffrées refusées en production', { err: e });
  process.exit(1);
}

const app = await creerServeur({
  trustProxy: process.env['IDENTITE_TRUST_PROXY'] === 'true',
  limiteParMinute: Number(process.env['IDENTITE_LIMITE_PAR_MINUTE'] ?? '300'),
  verifierJeton: creerVerificateur({ emetteur, audience }),
  consentements: new ServiceConsentements(depot, env, drapeaux),
  depot,
  journalAcces,
  // Délai de revue des bris de glace : proposition de 24 h, à valider par le porteur de projet.
  revue: new ServiceRevue(
    journalAcces,
    env,
    Number(process.env['REVUE_BRIS_DE_GLACE_DELAI_HEURES'] ?? '24'),
  ),
  ...(praticiens ? { praticiens } : {}),
  env,
  journal,
});

// Par défaut, seulement la machine locale ; `IDENTITE_HOST` permet de joindre le service depuis un
// autre conteneur (pile de recette, deploiement/recette).
await app.listen({ host: process.env['IDENTITE_HOST'] ?? '127.0.0.1', port });
journal.info('service identité démarré', { port });
