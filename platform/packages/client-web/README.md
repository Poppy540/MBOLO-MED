# `@mbolo/client-web`

Briques communes des applications web (patient, professionnel) :

| Module | Rôle |
|---|---|
| `auth.ts` | Connexion OpenID Connect avec PKCE S256, état anti-CSRF, jeton en mémoire |
| `api.ts` | Appels avec le jeton, erreurs en phrases simples ; abandon après 20 s sans réponse (`DELAI_REQUETE_MS`), « Pas de réseau » ou « réseau trop lent » au lieu de « service indisponible » ; après un envoi sans réponse, l'action a peut-être été faite : « Vérifiez avant de réessayer » ; `appelReseau`, même délai et mêmes messages pour les écrans qui lisent eux-mêmes la réponse (paiement, partages, proches, photos d'identité, documents, reçus ; dans l'espace professionnel : vérifications, remboursements, assistance), 2 min pour l'envoi d'une photo (`DELAI_ENVOI_FICHIER_MS`) |
| `format.ts` | Dates au fuseau et dans la langue du pays ; saisie locale → instant (heure d'été comprise) |
| `repli.ts` | Décision de repli audio (qualité mauvaise 5 s ou connexion perdue) ; `economiserDonnees` : téléphone en économie de données (`navigator.connection.saveData`) ou réseau 2G → la consultation commence en audio seulement |
| `suivi.ts` | `suivre` : vérification périodique économe en données (paiement en attente) : une requête à la fois, toutes les 3 s pendant la première minute puis toutes les 10 s (`RYTHME_SUIVI`), rien quand l'application est en arrière-plan, vérification dès son retour ; 104 requêtes au lieu de 300 sur les 15 minutes d'une réservation |
| `visio.ts` | LiveKit chargé à la demande, micro et caméra demandés avant la connexion (micro seul si la consultation commence en audio seulement : ni caméra ni vidéo reçue), basse définition (384 × 216), voix au préréglage « parole » (24 kbit/s, silence non transmis, correction d'erreurs d'Opus sans redondance RED) |
| `consultation.tsx` | Écran de téléconsultation commun |
| `focus.ts` | Au changement d'écran, focus sur le titre (`h2`) du nouvel écran, même chargé à la demande (WCAG 2.4.3), sans reprendre le focus si la personne l'a déplacé pendant le chargement : `useTitreAuFocus(ecran.nom)`, aussi pour les sous-écrans (`useTitreAuFocus(choisi ?? 'liste')`) |
| `hors-ligne.ts`, `hors-ligne-vue.tsx` | Dernière liste de rendez-vous connue (identifiant, horaire, durée seulement), vue sans réseau, enregistrement du service worker |
| `scripts/budget.mjs` | Budget de poids des deux applications, après `vite build` (gzip) : 30 Ko à l'ouverture, 8 Ko par écran chargé à la demande, 160 Ko pour la vidéo ; `pnpm build` échoue au-delà |
| `sw.js` | Source unique du service worker, copiée dans `public/` de chaque application (un test vérifie l'identité) |

Paquet source (TypeScript servi tel quel aux applications par Vite) : pas d'étape de construction.
