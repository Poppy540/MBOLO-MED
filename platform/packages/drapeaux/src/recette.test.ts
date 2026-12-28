import { describe, expect, it } from 'vitest';
import {
  AdminDrapeaux,
  dependancesInactives,
  dependants,
  estDrapeau,
  lireCiblage,
  ordreDesactivation,
  strategie,
} from './recette.js';

describe('règles du catalogue appliquées en recette', () => {
  it('reconnaît seulement les flags du catalogue', () => {
    expect(estDrapeau('teleconsultation.video')).toBe(true);
    expect(estDrapeau('inconnu.flag')).toBe(false);
  });

  it('trouve les flags qui dépendent d’un autre, directement ou non', () => {
    expect(dependants('consentement.proche')).toEqual(['documents.proche']);
    expect(new Set(dependants('paiement.mobile-money'))).toEqual(
      new Set(['facturation.recus', 'reversements.professionnels']),
    );
    expect(dependants('documents.proche')).toEqual([]);
  });

  it('refuse une activation dont une dépendance est inactive', () => {
    expect(dependancesInactives('facturation.recus', new Set())).toEqual(['paiement.mobile-money']);
    expect(dependancesInactives('facturation.recus', new Set(['paiement.mobile-money']))).toEqual(
      [],
    );
  });

  it('désactive d’abord les dépendants actifs (retour arrière)', () => {
    const actifs = new Set(['paiement.mobile-money', 'facturation.recus']);
    expect(ordreDesactivation('paiement.mobile-money', actifs)).toEqual([
      'facturation.recus',
      'paiement.mobile-money',
    ]);
  });
});

describe('ciblage', () => {
  it('lit une cohorte de comptes ou un pourcentage, pas les deux', () => {
    expect(lireCiblage(['--comptes', 'a1b2,c3-d4'])).toEqual({ comptes: ['a1b2', 'c3-d4'] });
    expect(lireCiblage(['--pourcentage', '10'])).toEqual({ pourcentage: 10 });
    expect(() => lireCiblage([])).toThrow();
    expect(() => lireCiblage(['--comptes', 'a', '--pourcentage', '5'])).toThrow();
  });

  it('refuse un identifiant ou un pourcentage hors liste fermée', () => {
    expect(() => lireCiblage(['--comptes', "a' OR 1=1"])).toThrow();
    expect(() => lireCiblage(['--pourcentage', '150'])).toThrow();
    expect(() => lireCiblage(['--pourcentage', '2.5'])).toThrow();
  });

  it('cible les comptes par une contrainte sur userId', () => {
    expect(strategie('teleconsultation.video', { comptes: ['x'] })).toMatchObject({
      parameters: { rollout: '100' },
      constraints: [{ contextName: 'userId', operator: 'IN', values: ['x'] }],
    });
  });
});

describe('client d’administration (Unleash simulé)', () => {
  function unleashSimule(actifs: string[], declares: string[]) {
    const appels: string[] = [];
    const appeler = (async (url: string | URL, init?: RequestInit) => {
      const chemin = String(url).replace('http://u/api/admin/projects/default/features', '');
      appels.push(`${init?.method ?? 'GET'} ${chemin}`);
      if (chemin === '' && !init?.method) {
        const features = declares.map((name) => ({
          name,
          environments: [{ name: 'development', enabled: actifs.includes(name) }],
        }));
        return new Response(JSON.stringify({ features }), { status: 200 });
      }
      if (chemin.endsWith('/strategies') && !init?.method)
        return new Response('[]', { status: 200 });
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
    return {
      admin: new AdminDrapeaux({
        url: 'http://u/api',
        jeton: 't',
        environnement: 'development',
        appeler,
      }),
      appels,
    };
  }

  it('refuse d’activer un flag dont la dépendance est inactive, sans rien écrire', async () => {
    const { admin, appels } = unleashSimule([], ['facturation.recus', 'paiement.mobile-money']);
    await expect(admin.activer('facturation.recus', { pourcentage: 100 })).rejects.toThrow(
      /paiement\.mobile-money/,
    );
    expect(appels.filter((a) => !a.startsWith('GET'))).toEqual([]);
  });

  it('désactive en cascade, dépendants d’abord', async () => {
    const { admin, appels } = unleashSimule(
      ['paiement.mobile-money', 'facturation.recus'],
      ['paiement.mobile-money', 'facturation.recus'],
    );
    expect(await admin.desactiver('paiement.mobile-money')).toEqual([
      'facturation.recus',
      'paiement.mobile-money',
    ]);
    expect(appels.filter((a) => a.startsWith('POST'))).toEqual([
      'POST /facturation.recus/environments/development/off',
      'POST /paiement.mobile-money/environments/development/off',
    ]);
  });

  it('ne déclare que les flags absents', async () => {
    const { admin } = unleashSimule([], ['teleconsultation.video']);
    const crees = await admin.declarer();
    expect(crees).not.toContain('teleconsultation.video');
    expect(crees).toContain('paiement.mobile-money');
  });
});
