// Ligne de commande des feature flags de la recette (données FICTIVES), lancée par un humain
// habilité via deploiement/recette/drapeaux.sh, dans le réseau interne de la recette.
//   etat | declarer | activer <flag> (--comptes <sujets> | --pourcentage <0-100>) | desactiver <flag>
// Refusée en production : là, l'activation se fait dans la console par une personne habilitée.
import { AdminDrapeaux, estDrapeau, lireCiblage } from './recette.js';
import { CATALOGUE } from './catalogue.js';

const ecrire = (ligne: string): void => {
  process.stdout.write(`${ligne}\n`);
};

async function principal(args: string[]): Promise<void> {
  if (process.env['MBOLO_ENV'] === 'prod') {
    throw new Error(
      'Refusé en production : activation par une personne habilitée dans la console.',
    );
  }
  const jeton = process.env['UNLEASH_ADMIN_TOKEN'];
  if (!jeton) throw new Error('UNLEASH_ADMIN_TOKEN manquant (unleash.env de la recette).');
  const admin = new AdminDrapeaux({
    url: process.env['UNLEASH_ADMIN_URL'] ?? 'http://unleash:4242/api',
    jeton,
    environnement: process.env['UNLEASH_ENVIRONNEMENT'] ?? 'development',
  });
  const [commande, nom = ''] = args;
  switch (commande) {
    case 'etat':
      for (const e of await admin.etat()) {
        const deps = CATALOGUE[e.nom].dependances.join(', ') || '—';
        const etat = !e.declare ? 'non déclaré' : e.actif ? 'ACTIF' : 'désactivé';
        ecrire(
          `${e.nom.padEnd(30)} ${etat.padEnd(12)} vague ${CATALOGUE[e.nom].vague}  dépend de : ${deps}`,
        );
      }
      return;
    case 'declarer': {
      const crees = await admin.declarer();
      ecrire(
        crees.length
          ? `Déclarés (désactivés) : ${crees.join(', ')}`
          : 'Tous les flags sont déjà déclarés.',
      );
      return;
    }
    case 'activer':
      if (!estDrapeau(nom)) throw new Error(`Flag inconnu du catalogue : ${nom}`);
      await admin.activer(nom, lireCiblage(args.slice(2)));
      ecrire(`${nom} activé.`);
      return;
    case 'desactiver': {
      if (!estDrapeau(nom)) throw new Error(`Flag inconnu du catalogue : ${nom}`);
      const ordre = await admin.desactiver(nom);
      ecrire(`Désactivés, dans l'ordre : ${ordre.join(', ')}`);
      return;
    }
    default:
      throw new Error(
        'Usage : etat | declarer | activer <flag> (--comptes <sujets> | --pourcentage <0-100>) | desactiver <flag>',
      );
  }
}

principal(process.argv.slice(2)).catch((e: unknown) => {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
