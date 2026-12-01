// « Sécurité », rôle responsable-securite (double authentification, jamais un agent IA) : plan
// d'incident, écarts E3 et E4 de l'exercice sur table n°1.
// - Accès contestés par les patients : chaque contestation, avec l'accès en cause (compte, rôles,
//   accordé ou refusé, urgence et motif).
// - Traces d'un compte depuis 1 h, 24 h, 7 j ou 30 j : ce qu'il a demandé et obtenu, et les dossiers
//   obtenus. Seules des références sont affichées, jamais le contenu d'un dossier.
// Le service `identite` décide et trace chaque consultation. Chargé à la demande.
import { useEffect, useState } from 'preact/hooks';
import { appelReseau, creerTraducteur } from '@mbolo/client-web';
import { CONFIG } from './config.js';
import { frSecurite } from './textes-fr-securite.js';

const t = creerTraducteur(frSecurite, CONFIG.langue);

interface Acces {
  traceId: string;
  date: string;
  demandeur: string;
  roles: string[];
  autorise: boolean;
  motif?: string;
  urgence: boolean;
}

interface Contestation {
  contestationId: string;
  date: string;
  patientId: string;
  acces?: Acces;
}

interface Trace {
  traceId: string;
  date: string;
  type: string;
  cible: string;
  autorise: boolean;
  motif?: string;
  source: string;
}

interface Traces {
  traces: Trace[];
  dossiersAccordes: string[];
}

class ErreurSecurite extends Error {}

async function lire<T>(jeton: string, chemin: string): Promise<T> {
  let r: Response;
  try {
    r = await appelReseau(`${CONFIG.apiIdentite}${chemin}`, {
      headers: { authorization: `Bearer ${jeton}` },
    });
  } catch (e) {
    // Réseau coupé ou trop lent (délai dépassé) : message simple d'`appelReseau`.
    throw new ErreurSecurite((e as Error).message);
  }
  if (!r.ok) {
    const e = (await r.json().catch(() => ({}))) as { erreur?: string };
    throw new ErreurSecurite(e.erreur ?? t('secu.indisponible'));
  }
  return (await r.json()) as T;
}

/** Périodes proposées, en heures. 30 jours est la fenêtre maximale du service : une minute de moins. */
const PERIODES = [
  { heures: 1, cle: 'secu.traces.uneHeure' },
  { heures: 24, cle: 'secu.traces.unJour' },
  { heures: 7 * 24, cle: 'secu.traces.uneSemaine' },
  { heures: 30 * 24 - 1 / 60, cle: 'secu.traces.unMois' },
] as const;

function LigneAcces(p: { acces: Acces; quand: (iso: string) => string }) {
  const a = p.acces;
  return (
    <>
      <span>{t('secu.acces.le', { date: p.quand(a.date) })}</span>
      <br />
      <small>
        {t('secu.acces.compte', { compte: a.demandeur })}
        <br />
        {t('secu.acces.roles', { roles: a.roles.join(', ') })}
        <br />
        <strong>{t(a.autorise ? 'secu.acces.accorde' : 'secu.acces.refuse')}</strong>
        {a.urgence && <> {t('secu.acces.urgence')}</>}
        {a.motif && (
          <>
            <br />
            {t('secu.acces.motif', { motif: a.motif })}
          </>
        )}
      </small>
    </>
  );
}

export function Securite(p: {
  jeton: string;
  quand: (iso: string) => string;
  signaler: (m?: string) => void;
}) {
  const [contestations, setContestations] = useState<Contestation[]>();
  const [compte, setCompte] = useState('');
  const [heures, setHeures] = useState<number>(PERIODES[1].heures);
  const [traces, setTraces] = useState<Traces>();

  useEffect(() => {
    lire<{ contestations: Contestation[] }>(p.jeton, '/securite/contestations')
      .then((r) => setContestations(r.contestations))
      .catch((e: unknown) => p.signaler((e as Error).message));
  }, []);

  const chercher = async (sujet: string, h = heures) => {
    setCompte(sujet);
    setTraces(undefined);
    if (!sujet) return;
    p.signaler(undefined);
    const depuis = new Date(Date.now() - h * 3_600_000).toISOString();
    try {
      setTraces(
        await lire<Traces>(
          p.jeton,
          `/securite/traces-compte?sujet=${encodeURIComponent(sujet)}&depuis=${encodeURIComponent(depuis)}`,
        ),
      );
    } catch (e) {
      p.signaler((e as Error).message);
    }
  };

  const dossiers = traces?.dossiersAccordes ?? [];

  return (
    <section>
      <h2>
        <span aria-hidden="true">🛡️</span> {t('secu.titre')}
      </h2>
      <p>{t('secu.explication')}</p>

      <h3>{t('secu.contestations.titre')}</h3>
      {contestations === undefined ? (
        <p aria-live="polite">{t('secu.chargement')}</p>
      ) : contestations.length === 0 ? (
        <p>{t('secu.contestations.aucune')}</p>
      ) : (
        <ul class="liste" aria-label={t('secu.contestations.titre')}>
          {contestations.map((c) => (
            <li key={c.contestationId} data-trace={c.acces?.traceId ?? ''}>
              <strong>{t('secu.contestations.le', { date: p.quand(c.date) })}</strong>
              <br />
              {c.acces ? (
                <>
                  <LigneAcces acces={c.acces} quand={p.quand} />
                  <div class="actions">
                    <button onClick={() => void chercher(c.acces?.demandeur ?? '', 24)}>
                      {t('secu.voirTraces')}
                    </button>
                  </div>
                </>
              ) : (
                <small>{t('secu.contestations.introuvable')}</small>
              )}
            </li>
          ))}
        </ul>
      )}

      <h3>{t('secu.traces.titre')}</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void chercher(compte.trim());
        }}
      >
        <label>
          {t('secu.traces.compte')}
          <input
            name="compte"
            value={compte}
            required
            pattern="[A-Za-z0-9\-.]{1,64}"
            autocomplete="off"
            onInput={(e) => setCompte((e.target as HTMLInputElement).value)}
          />
        </label>
        <label>
          {t('secu.traces.periode')}
          <select
            name="periode"
            value={String(heures)}
            onChange={(e) => setHeures(Number((e.target as HTMLSelectElement).value))}
          >
            {PERIODES.map((x) => (
              <option key={x.cle} value={String(x.heures)}>
                {t(x.cle)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" class="principal">
          {t('secu.traces.chercher')}
        </button>
      </form>
      {traces && (
        <>
          {/* Résultat annoncé par le lecteur d'écran, sans déplacer le focus. */}
          <p role="status">
            {dossiers.length === 0
              ? t('secu.traces.aucunDossier')
              : t('secu.traces.dossiers', { nombre: dossiers.length, liste: dossiers.join(', ') })}
          </p>
          {traces.traces.length === 0 ? (
            <p>{t('secu.traces.aucune')}</p>
          ) : (
            <ul class="liste" aria-label={t('secu.traces.liste')}>
              {traces.traces.map((x) => (
                <li key={x.traceId} data-trace-compte={x.traceId} data-type={x.type}>
                  <strong>{p.quand(x.date)}</strong> — {x.type} —{' '}
                  {t(x.autorise ? 'secu.acces.accorde' : 'secu.acces.refuse')}
                  <br />
                  <small>
                    {t('secu.trace.cible', { cible: x.cible })}
                    {x.motif && (
                      <>
                        <br />
                        {t('secu.acces.motif', { motif: x.motif })}
                      </>
                    )}
                    <br />
                    {t('secu.trace.source', { source: x.source })}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
