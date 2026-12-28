// Gestion des feature flags de l'environnement de recette (données FICTIVES), par l'API
// d'administration d'Unleash. Utilisé par un humain habilité (deploiement/recette/drapeaux.sh) :
// jamais en production, où l'activation se fait dans la console par une personne habilitée
// (ADR-0003, ADR-0007, docs/deploiement/flags.md).
// Règles du catalogue appliquées : un flag ne s'active que si ses dépendances sont actives ;
// le retour arrière d'un flag désactive d'abord ceux qui en dépendent.
import { CATALOGUE, type NomDrapeau, NOMS_DRAPEAUX } from './catalogue.js';

export function estDrapeau(nom: string): nom is NomDrapeau {
  return (NOMS_DRAPEAUX as string[]).includes(nom);
}

/** Flags qui dépendent de `nom`, directement ou non, les plus éloignés d'abord. */
export function dependants(nom: NomDrapeau): NomDrapeau[] {
  const resultat: NomDrapeau[] = [];
  const visiter = (cible: NomDrapeau): void => {
    for (const autre of NOMS_DRAPEAUX) {
      const deps: readonly string[] = CATALOGUE[autre].dependances;
      if (deps.includes(cible) && !resultat.includes(autre)) {
        visiter(autre);
        resultat.push(autre);
      }
    }
  };
  visiter(nom);
  return resultat;
}

/** Dépendances de `nom` qui ne sont pas actives (vide : activation possible). */
export function dependancesInactives(nom: NomDrapeau, actifs: ReadonlySet<string>): string[] {
  const deps: readonly string[] = CATALOGUE[nom].dependances;
  return deps.filter((d) => !actifs.has(d));
}

/** Ordre de désactivation : les dépendants actifs (les plus éloignés d'abord), puis le flag. */
export function ordreDesactivation(nom: NomDrapeau, actifs: ReadonlySet<string>): NomDrapeau[] {
  return [...dependants(nom).filter((d) => actifs.has(d)), nom];
}

export type Ciblage = { comptes: string[] } | { pourcentage: number };

const COMPTE = /^[A-Za-z0-9-]{1,64}$/;

/** Ciblage lu sur la ligne de commande ; refuse tout ce qui n'est pas une liste fermée et sûre. */
export function lireCiblage(args: readonly string[]): Ciblage {
  const i = args.indexOf('--comptes');
  const j = args.indexOf('--pourcentage');
  if (i < 0 === j < 0) {
    throw new Error('Indiquer soit --comptes <sujet1,sujet2>, soit --pourcentage <0 à 100>.');
  }
  if (i >= 0) {
    const comptes = (args[i + 1] ?? '').split(',').filter(Boolean);
    if (comptes.length === 0 || !comptes.every((c) => COMPTE.test(c))) {
      throw new Error(
        '--comptes : identifiants de comptes Keycloak (sujets), séparés par des virgules.',
      );
    }
    return { comptes };
  }
  const p = Number(args[j + 1]);
  if (!Number.isInteger(p) || p < 0 || p > 100) {
    throw new Error('--pourcentage : nombre entier de 0 à 100.');
  }
  return { pourcentage: p };
}

/** Stratégie Unleash du ciblage (déploiement progressif, contrainte sur le compte si cohorte). */
export function strategie(nom: NomDrapeau, c: Ciblage): Record<string, unknown> {
  if ('comptes' in c) {
    return {
      name: 'flexibleRollout',
      parameters: { rollout: '100', stickiness: 'default', groupId: nom },
      constraints: [{ contextName: 'userId', operator: 'IN', values: c.comptes }],
    };
  }
  return {
    name: 'flexibleRollout',
    parameters: { rollout: String(c.pourcentage), stickiness: 'default', groupId: nom },
    constraints: [],
  };
}

export interface OptionsAdmin {
  /** Ex. http://unleash:4242/api */
  url: string;
  jeton: string;
  environnement: string;
  appeler?: typeof fetch;
}

export interface EtatDrapeau {
  nom: NomDrapeau;
  declare: boolean;
  actif: boolean;
}

/** Client minimal de l'API d'administration d'Unleash (projet `default`). */
export class AdminDrapeaux {
  private readonly appeler: typeof fetch;
  constructor(private readonly o: OptionsAdmin) {
    this.appeler = o.appeler ?? fetch;
  }

  private async requete(chemin: string, init: RequestInit = {}, accepter409 = false) {
    const r = await this.appeler(`${this.o.url}/admin/projects/default/features${chemin}`, {
      ...init,
      headers: { authorization: this.o.jeton, 'content-type': 'application/json' },
    });
    if (!r.ok && !(accepter409 && r.status === 409)) {
      throw new Error(`Unleash ${init.method ?? 'GET'} ${chemin || '/'} : ${r.status}`);
    }
    return r;
  }

  /** État de chaque flag du catalogue dans l'environnement de recette. */
  async etat(): Promise<EtatDrapeau[]> {
    const corps = (await (await this.requete('')).json()) as {
      features?: { name: string; environments?: { name: string; enabled: boolean }[] }[];
    };
    const connus = new Map((corps.features ?? []).map((f) => [f.name, f]));
    return NOMS_DRAPEAUX.map((nom) => {
      const f = connus.get(nom);
      const env = f?.environments?.find((e) => e.name === this.o.environnement);
      return { nom, declare: Boolean(f), actif: Boolean(env?.enabled) };
    });
  }

  /** Déclare dans Unleash les flags du catalogue absents, désactivés (aucun n'est modifié). */
  async declarer(): Promise<NomDrapeau[]> {
    const crees: NomDrapeau[] = [];
    for (const e of await this.etat()) {
      if (e.declare) continue;
      await this.requete(
        '',
        {
          method: 'POST',
          body: JSON.stringify({
            name: e.nom,
            type: 'release',
            description: `${CATALOGUE[e.nom].description} [recette]`,
          }),
        },
        true,
      );
      crees.push(e.nom);
    }
    return crees;
  }

  /** Active un flag pour un ciblage, si ses dépendances sont actives. */
  async activer(nom: NomDrapeau, c: Ciblage): Promise<void> {
    const etat = await this.etat();
    if (!etat.find((e) => e.nom === nom)?.declare) {
      throw new Error(`${nom} n'est pas déclaré dans Unleash : lancer d'abord « declarer ».`);
    }
    const actifs = new Set(etat.filter((e) => e.actif).map((e) => e.nom));
    const manquantes = dependancesInactives(nom, actifs);
    if (manquantes.length > 0) {
      throw new Error(`${nom} dépend de flags inactifs : ${manquantes.join(', ')}.`);
    }
    const env = `/${nom}/environments/${this.o.environnement}`;
    const existantes = (await (await this.requete(`${env}/strategies`)).json()) as { id: string }[];
    for (const st of existantes)
      await this.requete(`${env}/strategies/${st.id}`, { method: 'DELETE' });
    await this.requete(`${env}/strategies`, {
      method: 'POST',
      body: JSON.stringify(strategie(nom, c)),
    });
    await this.requete(`${env}/on`, { method: 'POST' });
  }

  /** Retour arrière : désactive le flag et, d'abord, les flags actifs qui en dépendent. */
  async desactiver(nom: NomDrapeau): Promise<NomDrapeau[]> {
    const actifs = new Set((await this.etat()).filter((e) => e.actif).map((e) => e.nom));
    const ordre = ordreDesactivation(nom, actifs);
    for (const f of ordre) {
      await this.requete(`/${f}/environments/${this.o.environnement}/off`, { method: 'POST' });
    }
    return ordre;
  }
}
