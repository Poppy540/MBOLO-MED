// Garde-fou des exceptions de sécurité qui reposent sur l'absence de cache dans `unleash-client`
// (`glob` via `make-fetch-happen` → `cacache` ; avant elle, FP-2026-001, levée le 2026-12-22).
// Ces failles ne touchent qu'un cache ; elles sont acceptées parce que `unleash-client` n'en active
// aucun. Si une mise à jour en active un, ce test échoue : réexaminer les exceptions
// (docs/securite/scans.md) avant toute fusion.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dossier = dirname(createRequire(import.meta.url).resolve('unleash-client'));
const sources = (readdirSync(dossier, { recursive: true }) as string[])
  .filter((f) => f.endsWith('.js'))
  .map((f) => readFileSync(join(dossier, f), 'utf8'));

describe('unleash-client sans cache HTTP (exceptions de docs/securite/scans.md)', () => {
  it('appelle bien make-fetch-happen (le test regarde le bon code)', () => {
    expect(sources.some((s) => s.includes('make-fetch-happen'))).toBe(true);
  });

  it('ne lui donne jamais d’emplacement ni de gestionnaire de cache', () => {
    expect(sources.filter((s) => /cachePath|cacheManager/.test(s))).toEqual([]);
  });
});
