// Micro simulé des e2e : un fichier son connu au lieu du bip continu de Chrome. Le bip par défaut
// a changé avec Chromium 159 (son continu) et la mesure de consommation en audio seulement en
// dépendait : le silence n'était plus jamais détecté. Ce fichier imite une conversation, où
// chacun parle environ 40 % du temps : 1 s de son (440 Hz), puis 1,5 s de silence, en boucle.
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FREQUENCE = 16_000;

/** Écrit le fichier WAV (16 kHz, mono, 16 bits) et rend son chemin. */
export function ecrireParoleFictive(son = 1, pause = 1.5, cycles = 4): string {
  const n = Math.round((son + pause) * FREQUENCE * cycles);
  const d = Buffer.alloc(44 + 2 * n);
  d.write('RIFF', 0);
  d.writeUInt32LE(36 + 2 * n, 4);
  d.write('WAVEfmt ', 8);
  d.writeUInt32LE(16, 16);
  d.writeUInt16LE(1, 20); // PCM
  d.writeUInt16LE(1, 22); // mono
  d.writeUInt32LE(FREQUENCE, 24);
  d.writeUInt32LE(2 * FREQUENCE, 28);
  d.writeUInt16LE(2, 32);
  d.writeUInt16LE(16, 34);
  d.write('data', 36);
  d.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) {
    const t = (i / FREQUENCE) % (son + pause);
    const v = t < son ? Math.round(9000 * Math.sin((2 * Math.PI * 440 * i) / FREQUENCE)) : 0;
    d.writeInt16LE(v, 44 + 2 * i);
  }
  const chemin = join(tmpdir(), 'mbolo-e2e-parole-fictive.wav');
  writeFileSync(chemin, d);
  return chemin;
}
