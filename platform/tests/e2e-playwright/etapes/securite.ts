// Étapes « en-têtes de sécurité des API » (revue ASVS n°1, C1). Données FICTIVES uniquement.
import { expect, type Browser } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import {
  APP_PATIENT_URL,
  APP_PRO_URL,
  CONSULTATION_URL,
  DOCUMENTS_URL,
  IDENTITE_URL,
  INVITATIONS_URL,
  NOTIFICATIONS_URL,
  PAIEMENT_URL,
  TELECONSULTATION_URL,
} from '../configuration.js';
import { Then, When, revendications, saisirIdentifiants, type Monde } from './fixtures.js';

const SERVICES: Record<string, string> = {
  consultation: CONSULTATION_URL,
  documents: DOCUMENTS_URL,
  identite: IDENTITE_URL,
  invitations: INVITATIONS_URL,
  notifications: NOTIFICATIONS_URL,
  paiement: PAIEMENT_URL,
  teleconsultation: TELECONSULTATION_URL,
};

const verifier = (r: Response, libelle: string) => {
  expect(r.headers.get('cache-control'), libelle).toBe('no-store');
  expect(r.headers.get('x-content-type-options'), libelle).toBe('nosniff');
};

Then(
  'les réponses de {string} à ces adresses interdisent le cache et la devinette du type :',
  async ({ monde }, identifiant: string, table: DataTable) => {
    for (const { service, chemin } of table.hashes() as { service: string; chemin: string }[]) {
      const base = SERVICES[service];
      if (!base) throw new Error(`Service inconnu : ${service}`);
      const r = await fetch(`${base}${chemin}`, {
        headers: { authorization: `Bearer ${monde.jetons.get(identifiant) ?? ''}` },
      });
      // Le statut importe peu (fonction fermée, 403…) : les en-têtes valent pour toute réponse.
      verifier(r, `${service} ${chemin} (${r.status})`);
    }
  },
);

Then(
  'une réponse d’erreur sans jeton de {string} interdit aussi le cache',
  async ({ monde }, service: string) => {
    const r = await fetch(`${SERVICES[service] ?? ''}/mes-documents`);
    monde.reponse = { statut: r.status, corps: {} };
    expect(r.status).toBe(401);
    verifier(r, `${service} sans jeton`);
  },
);

Then(
  'l’application {string} se charge avec sa politique de sécurité du contenu, sans violation',
  async ({ browser }: { browser: Browser }, application: string) => {
    const contexte = await browser.newContext();
    const page = await contexte.newPage();
    const violations: string[] = [];
    page.on('console', (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    await page.goto(application === 'patient' ? APP_PATIENT_URL : APP_PRO_URL);
    await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content');
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(violations).toEqual([]);
    await contexte.close();
  },
);

// ── Écran « Sécurité » de l'espace professionnel (plan d'incident, E3 et E4) ──────────────────

const PRO = 'espace professionnel';
const ecranPro = (monde: Monde) => {
  const p = monde.visio.get(PRO)?.page;
  if (!p) throw new Error('L’espace professionnel n’est pas ouvert dans ce scénario.');
  return p;
};

When(
  '{string} ouvre l’écran sécurité de l’espace professionnel',
  async ({ monde, browser }: { monde: Monde; browser: Browser }, identifiant: string) => {
    const contexte = await browser.newContext();
    const p = await contexte.newPage();
    monde.visio.set(PRO, { contexte, page: p });
    await p.goto(`${APP_PRO_URL}/`);
    await p.getByRole('button', { name: 'Se connecter' }).click();
    await saisirIdentifiants(p, identifiant, true);
    // Le responsable sécurité arrive directement sur son écran, sans menu de soignant.
    await expect(p.getByRole('heading', { name: 'Sécurité', level: 2 })).toBeVisible();
    await expect(p.getByRole('button', { name: /Rendez-vous/ })).toHaveCount(0);
  },
);

Then(
  'l’écran sécurité montre la contestation de cet accès, avec le compte de {string}',
  async ({ monde }, identifiant: string) => {
    const sujet = String(revendications(monde.jetons.get(identifiant) ?? '')['sub'] ?? '');
    const ligne = ecranPro(monde).locator(`li[data-trace="${monde.traceId ?? ''}"]`);
    await expect(ligne).toContainText(`Compte : ${sujet}`);
    await expect(ligne).toContainText('Accordé en urgence');
    await expect(ligne).toContainText('professionnel');
  },
);

When('le responsable sécurité affiche les traces du compte de cet accès', async ({ monde }) => {
  await ecranPro(monde)
    .locator(`li[data-trace="${monde.traceId ?? ''}"]`)
    .getByRole('button', { name: 'Voir les traces de ce compte' })
    .click();
});

Then(
  'l’écran sécurité indique que le dossier {string} a été obtenu par ce compte',
  async ({ monde }, dossier: string) => {
    const p = ecranPro(monde);
    await expect(p.getByRole('status')).toContainText(dossier);
    await expect(
      p
        .getByRole('list', { name: 'Traces du compte' })
        .locator('li[data-type="bris-de-glace"]', { hasText: `Patient/${dossier}` })
        .first(),
    ).toContainText('Accordé');
  },
);

When(
  'le responsable sécurité retire le compte de {string} des téléconsultations depuis l’écran',
  async ({ monde }, identifiant: string) => {
    const sujet = String(revendications(monde.jetons.get(identifiant) ?? '')['sub'] ?? '');
    const p = ecranPro(monde);
    await p.locator('input[name="compte-retrait"]').fill(sujet);
    await p.getByRole('button', { name: 'Retirer des téléconsultations en cours' }).click();
    // Deux clics : on choisit, puis on confirme.
    await p.getByRole('button', { name: 'Confirmer' }).click();
  },
);

Then(
  'l’écran sécurité confirme le retrait du compte d’au moins une téléconsultation',
  async ({ monde }) => {
    // Un scénario précédent peut laisser le même compte dans une autre salle : au moins une.
    await expect(ecranPro(monde).getByRole('alert')).toHaveText(
      /^Compte retiré de [1-9]\d* téléconsultations? en cours\.$/,
    );
  },
);

for (const [verbe, bouton] of [
  ['coupe', 'Marquer le compte « coupé »'],
  ['rétablit', 'Rétablir le compte'],
] as const) {
  When(
    `le responsable sécurité ${verbe} le compte du professionnel {string} depuis l’écran`,
    async ({ monde }, praticien: string) => {
      const p = ecranPro(monde);
      await p.locator('input[name="fiche"]').fill(praticien);
      await p.getByRole('button', { name: bouton }).click();
      await p.getByRole('button', { name: 'Confirmer' }).click();
    },
  );
}

Then('l’écran sécurité affiche {string}', async ({ monde }, texte: string) => {
  await expect(ecranPro(monde).getByRole('alert')).toHaveText(texte);
});
