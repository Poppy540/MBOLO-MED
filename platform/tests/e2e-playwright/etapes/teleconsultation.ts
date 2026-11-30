// Étapes « téléconsultation » : rendez-vous, jeton de salle, vraie connexion LiveKit dans deux
// navigateurs (micro simulé). Données FICTIVES uniquement ; rien n'est enregistré.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { expect, type Browser } from '@playwright/test';
import { creneauVideo } from '@mbolo/dossier-fhir';
import { FHIR_URL, NOTIFICATIONS_URL, TELECONSULTATION_URL, WEBRTC_URL } from '../configuration.js';
import { jetonService } from './dossier.js';
import { Given, Then, When, revendications, type Monde } from './fixtures.js';

// Bundle navigateur du client LiveKit, lu depuis le paquet installé (hors champ « exports »).
const require = createRequire(import.meta.url);
const CLIENT_LIVEKIT = readFileSync(
  join(dirname(require.resolve('livekit-client')), 'livekit-client.umd.js'),
  'utf8',
);

// Page minimale d'appel, servie sur localhost (contexte sécurisé pour le micro).
const ORIGINE = 'http://localhost:5173';
const PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<script src="/livekit-client.umd.js"></script></head><body><script>
window.rejoindre = async (url, jeton) => {
  const salle = new LivekitClient.Room({ adaptiveStream: true, dynacast: true });
  window.salle = salle;
  await salle.connect(url, jeton);
  await salle.localParticipant.setMicrophoneEnabled(true);
  // Caméra simulée : permet de vérifier l'affichage vidéo et le repli audio côté application.
  await salle.localParticipant.setCameraEnabled(true);
  return salle.state;
};
window.distants = () => [...window.salle.remoteParticipants.values()].map((p) => ({
  nom: p.name,
  audio: [...p.audioTrackPublications.values()].some((t) => t.isSubscribed),
}));
</script></body></html>`;

async function appeler(
  monde: Monde,
  methode: 'GET' | 'POST',
  chemin: string,
  jeton: string | undefined,
  corps?: unknown,
): Promise<void> {
  const r = await fetch(`${TELECONSULTATION_URL}${chemin}`, {
    method: methode,
    headers: {
      ...(jeton ? { authorization: `Bearer ${jeton}` } : {}),
      ...(corps !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(corps !== undefined ? { body: JSON.stringify(corps) } : {}),
  });
  monde.reponse = { statut: r.status, corps: (await r.json()) as Record<string, unknown> };
}

/**
 * Créneau libre du professionnel, qui commence dans 5 minutes : préparé directement dans le serveur
 * FHIR de test (agenda créé par la préparation globale), comme s'il avait été publié plus tôt.
 */
export async function creneauImminent(praticien: string): Promise<string> {
  const r = await fetch(`${FHIR_URL}/Slot`, {
    method: 'POST',
    headers: { 'content-type': 'application/fhir+json', prefer: 'return=representation' },
    body: JSON.stringify(
      creneauVideo({
        agendaId: `agenda-${praticien}`,
        debut: new Date(Date.now() + 5 * 60_000).toISOString(),
        dureeMinutes: 20,
        env: 'dev',
      }),
    ),
  });
  expect(r.status).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

async function reserver(monde: Monde, identifiant: string, creneauId: string): Promise<void> {
  await appeler(monde, 'POST', '/rendez-vous', monde.jetons.get(identifiant), { creneauId });
  if (monde.reponse?.statut === 201) monde.rendezVousId = String(monde.reponse.corps['id']);
}

When(
  '{string} demande un rendez-vous vidéo avec {string} maintenant',
  async ({ monde }, identifiant: string, praticien: string) => {
    const creneauId = await creneauImminent(praticien);
    monde.creneaux = [creneauId];
    monde.creneauInitial = creneauId;
    await reserver(monde, identifiant, creneauId);
  },
);

When(
  '{string} publie {int} créneaux de {int} minutes dans {int} jours',
  async ({ monde }, identifiant: string, nombre: number, duree: number, jours: number) => {
    const debut = new Date(Date.now() + jours * 24 * 3_600_000);
    debut.setUTCSeconds(0, 0);
    await appeler(monde, 'POST', '/creneaux', monde.jetons.get(identifiant), {
      debut: debut.toISOString(),
      dureeMinutes: duree,
      nombre,
    });
    if (monde.reponse?.statut === 201) {
      monde.creneaux = (monde.reponse.corps['creneaux'] as { id: string }[]).map((c) => c.id);
    }
  },
);

Then('les créneaux sont publiés', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(201);
  expect(monde.creneaux?.length).toBeGreaterThan(0);
});

Then('la publication est refusée car les créneaux se chevauchent', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(409);
});

async function creneauxLibres(monde: Monde, identifiant: string, praticien: string) {
  await appeler(monde, 'GET', `/praticiens/${praticien}/creneaux`, monde.jetons.get(identifiant));
  expect(monde.reponse?.statut).toBe(200);
  return (monde.reponse?.corps['creneaux'] as { id: string }[]).map((c) => c.id);
}

Then(
  '{string} voit ces créneaux libres chez {string}',
  async ({ monde }, identifiant: string, praticien: string) => {
    const libres = await creneauxLibres(monde, identifiant, praticien);
    for (const id of monde.creneaux ?? []) expect(libres).toContain(id);
  },
);

Then(
  '{string} ne voit plus ce créneau chez {string}',
  async ({ monde }, identifiant: string, praticien: string) => {
    expect(await creneauxLibres(monde, identifiant, praticien)).not.toContain(monde.creneaux?.[0]);
  },
);

// ADR-0026 : un professionnel non vérifié n'apparaît pas, et ses créneaux ne sont pas proposés.
Then(
  'l’annuaire de {string} montre {string} et pas {string}',
  async ({ monde }, identifiant: string, montre: string, cache: string) => {
    await appeler(monde, 'GET', '/praticiens', monde.jetons.get(identifiant));
    expect(monde.reponse?.statut).toBe(200);
    const ids = (monde.reponse?.corps['praticiens'] as { id: string }[]).map((p) => p.id);
    expect(ids).toContain(montre);
    expect(ids).not.toContain(cache);
  },
);

Then(
  'les créneaux de {string} ne sont pas proposés à {string}',
  async ({ monde }, praticien: string, identifiant: string) => {
    await appeler(monde, 'GET', `/praticiens/${praticien}/creneaux`, monde.jetons.get(identifiant));
    expect(monde.reponse?.statut).toBe(404);
  },
);

Then('le dossier médical garde ce créneau libre', async ({ monde }) => {
  const r = await fetch(`${FHIR_URL}/Slot/${monde.creneaux?.[0] ?? ''}`, {
    headers: { 'cache-control': 'no-cache' },
  });
  expect(((await r.json()) as { status: string }).status).toBe('free');
});

When('{string} réserve le premier de ces créneaux', async ({ monde }, identifiant: string) => {
  await reserver(monde, identifiant, monde.creneaux?.[0] ?? '');
});

When(
  '{string} réserve le créneau {string}',
  async ({ monde }, identifiant: string, creneauId: string) => {
    await reserver(monde, identifiant, creneauId);
  },
);

Then('la réservation est refusée car le créneau est introuvable', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(404);
});

Then("la réservation est refusée car le créneau n'est plus disponible", ({ monde }) => {
  expect(monde.reponse?.statut).toBe(409);
});

Then('le rendez-vous est enregistré', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(201);
});

// Lecture directe du serveur FHIR de test (hors passerelle) pour vérifier ce qui a été écrit.
Then(
  'le dossier médical contient ce rendez-vous entre {string} et {string}, sans motif',
  async ({ monde }, patient: string, praticien: string) => {
    const r = await fetch(`${FHIR_URL}/Appointment/${monde.rendezVousId ?? ''}`, {
      headers: { accept: 'application/fhir+json', 'cache-control': 'no-cache' },
    });
    expect(r.status).toBe(200);
    const a = (await r.json()) as Record<string, unknown> & {
      participant: { actor?: { reference?: string } }[];
      meta?: { tag?: { code?: string }[] };
    };
    expect(a['status']).toBe('booked');
    expect(a.participant.map((p) => p.actor?.reference).sort()).toEqual(
      [`Patient/${patient}`, `Practitioner/${praticien}`].sort(),
    );
    for (const champ of ['reasonCode', 'reasonReference', 'description', 'comment']) {
      expect(a[champ]).toBeUndefined();
    }
    expect(a.meta?.tag?.some((t) => t.code === 'fictif')).toBe(true);
  },
);

Then(
  '{string} retrouve ce rendez-vous dans ses rendez-vous',
  async ({ monde }, identifiant: string) => {
    await appeler(monde, 'GET', '/rendez-vous', monde.jetons.get(identifiant));
    expect(monde.reponse?.statut).toBe(200);
    const ids = (monde.reponse?.corps['rendezVous'] as { id: string }[]).map((r) => r.id);
    expect(ids).toContain(monde.rendezVousId);
  },
);

When(
  '{string} rejoint la téléconsultation',
  async ({ monde, browser }: { monde: Monde; browser: Browser }, identifiant: string) => {
    await appeler(
      monde,
      'POST',
      `/rendez-vous/${monde.rendezVousId ?? ''}/salle`,
      monde.jetons.get(identifiant),
    );
    expect(monde.reponse?.statut).toBe(200);
    expect(monde.reponse?.corps['url']).toBe(WEBRTC_URL);
    // Une page servie par `route.fulfill` n'a pas d'adresse réseau : Chrome (Local Network Access,
    // Chromium 158 et suivants) la traite comme publique et bloque ses appels vers 127.0.0.1
    // (« Failed to fetch » à la connexion LiveKit) sans la permission `local-network-access`.
    const contexte = await browser.newContext({
      permissions: ['microphone', 'camera', 'local-network-access'],
    });
    const page = await contexte.newPage();
    await page.route(`${ORIGINE}/**`, (route) =>
      route.request().url().endsWith('/livekit-client.umd.js')
        ? route.fulfill({ contentType: 'text/javascript', body: CLIENT_LIVEKIT })
        : route.fulfill({ contentType: 'text/html', body: PAGE }),
    );
    await page.goto(`${ORIGINE}/visio`);
    const etat = await page.evaluate(
      ([url, jeton]) =>
        (window as unknown as { rejoindre: (u: string, j: string) => Promise<string> }).rejoindre(
          url,
          jeton,
        ),
      [String(monde.reponse?.corps['url']), String(monde.reponse?.corps['jeton'])] as const,
    );
    expect(etat).toBe('connected');
    monde.visio.set(identifiant, { contexte, page });
  },
);

Then('{string} entend {string}', async ({ monde }, auditeur: string, libelle: string) => {
  const page = monde.visio.get(auditeur)?.page;
  if (!page) throw new Error(`${auditeur} n'a pas rejoint la salle.`);
  // Le son de l'autre participant est reçu (piste audio abonnée), avec un libellé neutre.
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (window as unknown as { distants: () => { nom: string; audio: boolean }[] }).distants(),
        ),
      { timeout: 15_000 },
    )
    .toEqual([{ nom: libelle, audio: true }]);
});

When(
  '{string} demande à entrer dans la salle de ce rendez-vous',
  async ({ monde }, identifiant: string) => {
    await appeler(
      monde,
      'POST',
      `/rendez-vous/${monde.rendezVousId ?? ''}/salle`,
      monde.jetons.get(identifiant),
    );
  },
);

// Plan d'incident (écart E2) : le compte visé est désigné par son identifiant Keycloak (`sub`).
When(
  '{string} retire {string} des téléconsultations en cours',
  async ({ monde }, demandeur: string, cible: string) => {
    const jetonCible = monde.jetons.get(cible);
    if (!jetonCible) throw new Error(`${cible} n'est pas connecté.`);
    await appeler(monde, 'POST', '/securite/retrait-salles', monde.jetons.get(demandeur), {
      sujet: revendications(jetonCible)['sub'],
    });
  },
);

Then('le retrait est refusé', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(403);
});

// Au moins la salle de ce rendez-vous : un scénario précédent peut laisser le même compte dans une
// autre salle encore ouverte, d'où un nombre qui dépend de l'ordre des scénarios.
Then('le compte est retiré des salles où il se trouvait', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(200);
  expect(Number(monde.reponse?.corps['salles'])).toBeGreaterThanOrEqual(1);
});

Then("{string} n'entend plus personne", async ({ monde }, auditeur: string) => {
  const page = monde.visio.get(auditeur)?.page;
  if (!page) throw new Error(`${auditeur} n'a pas rejoint la salle.`);
  await expect
    .poll(
      () => page.evaluate(() => (window as unknown as { distants: () => unknown[] }).distants()),
      { timeout: 15_000 },
    )
    .toEqual([]);
});

Then("l'entrée dans la salle est refusée", ({ monde }) => {
  expect(monde.reponse?.statut).toBe(404);
  expect(monde.reponse?.corps['jeton']).toBeUndefined();
});

Then("la téléconsultation n'est pas encore disponible pour ce compte", ({ monde }) => {
  expect(monde.reponse?.statut).toBe(403);
  expect(monde.reponse?.corps['erreur']).toBe('Fonction non disponible.');
});

Given("aucun jeton n'est présenté au service de téléconsultation", async ({ monde }) => {
  await appeler(monde, 'GET', '/rendez-vous', undefined);
});

Then('le service de téléconsultation exige une authentification', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(401);
});

When('{string} annule ce rendez-vous', async ({ monde }, identifiant: string) => {
  await appeler(
    monde,
    'POST',
    `/rendez-vous/${monde.rendezVousId ?? ''}/annulation`,
    monde.jetons.get(identifiant),
  );
});

Then('le rendez-vous est annulé', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(200);
  expect(monde.reponse?.corps['statut']).toBe('annule');
});

Then("l'annulation est refusée car le rendez-vous est introuvable", ({ monde }) => {
  expect(monde.reponse?.statut).toBe(404);
});

Then('la salle est fermée pour ce rendez-vous', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(409);
  expect(monde.reponse?.corps['jeton']).toBeUndefined();
});

// Lecture directe du serveur FHIR de test : le rendez-vous est conservé, avec qui a annulé et quand.
Then(
  'le dossier médical conserve ce rendez-vous annulé par {string}, sans motif',
  async ({ monde }, auteur: string) => {
    const r = await fetch(`${FHIR_URL}/Appointment/${monde.rendezVousId ?? ''}`, {
      headers: { accept: 'application/fhir+json', 'cache-control': 'no-cache' },
    });
    expect(r.status).toBe(200);
    const a = (await r.json()) as {
      status: string;
      cancelationReason?: { text?: string; coding?: { code?: string }[] };
      extension?: { url: string; valueDateTime?: string }[];
    };
    expect(a.status).toBe('cancelled');
    expect(a.cancelationReason?.coding?.[0]?.code).toBe(auteur);
    expect(a.cancelationReason?.text).toBeUndefined();
    const date = a.extension?.find((e) => e.url.endsWith('/date-annulation'))?.valueDateTime;
    expect(Date.now() - new Date(date ?? 0).getTime()).toBeLessThan(5 * 60_000);
  },
);

const dernier = (monde: Monde): string => monde.creneaux?.at(-1) ?? '';

When('{string} réserve le dernier de ces créneaux', async ({ monde }, identifiant: string) => {
  await reserver(monde, identifiant, dernier(monde));
});

When(
  '{string} reporte ce rendez-vous sur le premier de ces créneaux',
  async ({ monde }, identifiant: string) => {
    await appeler(
      monde,
      'POST',
      `/rendez-vous/${monde.rendezVousId ?? ''}/report`,
      monde.jetons.get(identifiant),
      { creneauId: monde.creneaux?.[0] ?? '' },
    );
  },
);

Then('le rendez-vous est reporté', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(200);
  expect(monde.reponse?.corps['creneauId']).toBe(monde.creneaux?.[0]);
  expect(monde.reponse?.corps['id']).toBe(monde.rendezVousId);
});

Then('le dossier médical rattache ce rendez-vous au nouveau créneau', async ({ monde }) => {
  const r = await fetch(`${FHIR_URL}/Appointment/${monde.rendezVousId ?? ''}`, {
    headers: { accept: 'application/fhir+json', 'cache-control': 'no-cache' },
  });
  const a = (await r.json()) as { status: string; slot?: { reference?: string }[] };
  expect(a.status).toBe('booked');
  expect(a.slot?.[0]?.reference).toBe(`Slot/${monde.creneaux?.[0] ?? ''}`);
});

Then(
  '{string} voit de nouveau le créneau initial chez {string}',
  async ({ monde }, identifiant: string, praticien: string) => {
    expect(await creneauxLibres(monde, identifiant, praticien)).toContain(monde.creneauInitial);
  },
);

async function retirer(monde: Monde, identifiant: string, creneauId: string): Promise<void> {
  await appeler(monde, 'POST', `/creneaux/${creneauId}/retrait`, monde.jetons.get(identifiant));
}

When('{string} retire le premier de ces créneaux', async ({ monde }, identifiant: string) => {
  await retirer(monde, identifiant, monde.creneaux?.[0] ?? '');
});

When('{string} retire le dernier de ces créneaux', async ({ monde }, identifiant: string) => {
  await retirer(monde, identifiant, dernier(monde));
});

Then('le créneau est retiré', async ({ monde }) => {
  expect(monde.reponse?.statut).toBe(200);
  expect(monde.reponse?.corps['statut']).toBe('retire');
  // Conservé dans le dossier, mais plus proposé.
  const r = await fetch(`${FHIR_URL}/Slot/${monde.creneaux?.[0] ?? ''}`, {
    headers: { accept: 'application/fhir+json', 'cache-control': 'no-cache' },
  });
  expect(((await r.json()) as { status: string }).status).toBe('busy-unavailable');
});

Then('le retrait est refusé car le créneau est réservé', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(409);
});

/** Boîte du canal simulé des notifications (lue avec le jeton du service de téléconsultation). */
export async function boite(): Promise<{ telephone: string; texte: string; date: string }[]> {
  const r = await fetch(`${NOTIFICATIONS_URL}/simulation/boite`, {
    headers: { authorization: `Bearer ${await jetonService('téléconsultation')}` },
  });
  expect(r.status).toBe(200);
  return ((await r.json()) as { messages: { telephone: string; texte: string; date: string }[] })
    .messages;
}

Given('la boîte des notifications simulées est relevée', async ({ monde }) => {
  monde.depuis = new Date().toISOString();
});

Then(
  'le numéro {string} reçoit le message {string}',
  async ({ monde }, telephone: string, extrait: string) => {
    const recus = async () =>
      (await boite()).filter((m) => m.telephone === telephone && m.date >= (monde.depuis ?? ''));
    // Un envoi fait par un traitement périodique (expiration d'une réservation) peut suivre de peu.
    await expect
      .poll(async () => (await recus()).map((m) => m.texte).join('\n'), { timeout: 5_000 })
      .toContain(extrait);
    // Aucune donnée de santé ni nom du professionnel dans un SMS.
    for (const m of await recus()) expect(m.texte).not.toMatch(/prac-|pat-|Dr|motif/i);
  },
);

Then('le numéro {string} ne reçoit aucun message', async ({ monde }, telephone: string) => {
  const recus = (await boite()).filter(
    (m) => m.telephone === telephone && m.date >= (monde.depuis ?? ''),
  );
  expect(recus).toEqual([]);
});

// Plan d'incident (écart E5) : marque « compte coupé » posée et levée par le responsable sécurité.
When(
  '{string} coupe le compte du professionnel {string}',
  async ({ monde }, demandeur: string, praticien: string) => {
    await appeler(
      monde,
      'POST',
      `/securite/professionnels/${praticien}/compte-coupe`,
      monde.jetons.get(demandeur),
    );
  },
);

When(
  '{string} rétablit le compte du professionnel {string}',
  async ({ monde }, demandeur: string, praticien: string) => {
    await appeler(
      monde,
      'POST',
      `/securite/professionnels/${praticien}/retablissement`,
      monde.jetons.get(demandeur),
    );
    expect(monde.reponse?.statut).toBe(200);
  },
);

Then('le compte du professionnel est coupé', ({ monde }) => {
  expect([200, 201]).toContain(monde.reponse?.statut);
  expect(monde.reponse?.corps).toEqual({ coupe: true });
});

Then('la coupure est refusée', ({ monde }) => {
  expect(monde.reponse?.statut).toBe(403);
});
