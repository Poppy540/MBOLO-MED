# Espace professionnel (prototype)

PWA légère (Preact + Vite, **13,4 Ko** compressés à l'ouverture ; même budget de poids que l'application patient, contrôlé par `pnpm build`) pour les professionnels de santé, sur le même modèle que l'application patient. Briques communes dans `@mbolo/client-web`.

## Parcours

1. **Connexion** : Keycloak, client public `mbolo-app-pro`, PKCE S256, **double authentification obligatoire** (rôle professionnel).
2. **Rendez-vous à venir** : « Rejoindre », « Reporter » (vers un de ses créneaux libres ; le patient est prévenu), « Annuler ».
3. **Mes créneaux** : publier 1 à 16 créneaux consécutifs (date et heure **au fuseau du pays déployé**, durée 15, 20 ou 30 min) ; liste des créneaux libres et réservés sur 14 jours ; « Retirer » un créneau libre.
4. **Dossier et compte-rendu** : depuis un rendez-vous, « Dossier » affiche les problèmes de santé et les comptes-rendus **si le patient a partagé son dossier** (sinon un message clair, et un **accès d'urgence** avec motif obligatoire, signalé et revu). Le professionnel rédige le compte-rendu (motif, observations, conclusion, conduite à tenir) ; aucune suggestion automatique.
5. **Téléconsultation** : même écran que le patient (vidéo 216p, repli audio automatique ou choisi).
6. **Vérifications à faire** (rôle `verification-identite`, ADR-0015 ; écran chargé à la demande, 2 Ko) : liste des patients à vérifier, identité déclarée et photos côte à côte (gardées en mémoire le temps de l'écran seulement ; **chaque ouverture est enregistrée dans le dossier du patient**), puis décision « vérifiée » (numéro d'assurance maladie ou provisoire), « refusée » (motif de la liste) ou « à refaire ». Un compte qui n'a que ce rôle arrive directement sur cet écran.
6 bis. **Numéros perdus** (rôle `verification-identite`, ADR-0023 ; écran chargé à la demande, 1,4 Ko) : patients qui ont perdu leur téléphone, confirmé un nouveau numéro par un code et envoyé deux nouvelles photos. Identité déclarée, **nouvelles photos** et **photos de l'inscription** encore conservées (sinon, comparaison avec l'identité seule) ; chaque ouverture est enregistrée dans le dossier du patient. « Accepter le nouveau numéro » (l'ancien numéro est prévenu par SMS, puis 24 heures sans code de connexion) ou « Refuser » (motif de la liste, aucun texte libre). **Le nouveau numéro n'est jamais affiché** : il reste chiffré jusqu'à la décision.
7. **Remboursements à valider** (rôle `validation-remboursement`, ADR-0017 ; écran chargé à la demande) : paiements reçus pour des rendez-vous annulés, avec montant, opérateur et date de préparation, **sans le patient ni le numéro**. « Valider » ou « Refuser », puis confirmer (deux clics, aucun texte libre) ; l'argent revient au téléphone qui a payé. Un compte qui n'a que ce rôle arrive directement sur cet écran.
8. **Assistance : aider un patient qui appelle** (rôle `assistance-patient` ; écran chargé à la demande, relais `/api/invitations`) : le patient qui ne peut pas agir dans son application appelle l'équipe. Numéro d'assurance ou provisoire → numéro de téléphone du dossier et nombre de proches, **rien d'autre** ; case « J'ai rappelé le patient à ce numéro » ; puis sa demande :
   - **Retirer tous ses proches** (ADR-0019) : date de naissance dite par le patient, **comparée par le service** (jamais affichée). Le patient reçoit un SMS de confirmation.
   - **Retrouver son compte** (ADR-0021, flag `compte.recuperation`) : date de naissance et **numéro lu par le patient sur sa carte**, comparés par le service. Le code de récupération s'affiche **une seule fois**, en grand, pour être dicté au patient (ou à son aidant, patient présent), avec son heure d'expiration ; le dossier n'est plus affiché, et le code disparaît dès que l'équipe clique « J'ai dicté le code ». Le patient le saisit dans « Mot de passe oublié ? ».
   - Chaque étape figure dans l'historique des accès du patient. Un compte qui n'a que ce rôle arrive directement sur cet écran.
   - **Rendez-vous à reprendre** (ADR-0026, étape 5 ; relais `/api/teleconsultation`) : rendez-vous à venir chez un professionnel suspendu ou à revérifier, le plus proche d'abord (date, « en attente de paiement »), sans nom ni motif ; « Rappeler le patient » demande au service `invitations` le numéro du dossier pour ce rendez-vous seulement (tracé dans le dossier du patient), puis « Masquer le numéro ». L'équipe propose un autre médecin ; rien n'est annulé automatiquement.
9. **Ma candidature** (rôle d'attente `professionnel-candidat`, ADR-0026 ; écran chargé à la demande, 3,7 Ko, relais `/api/documents`) : le professionnel invité lit et accepte la **charte de vérification** (`C-VERIFICATION-PRO`, texte provisoire), puis déclare sa **spécialité**, le **pays et le numéro de son inscription à l'Ordre** et ses **langues de consultation** (listes fermées du pays, envoyées par le service ; aucun texte libre ; modifiable tant que le dossier n'est pas vérifié), et envoie une photo de chaque pièce (diplôme, attestation d'inscription, pièce d'identité, assurance si demandée), réduite sur l'appareil et jamais gardée. Il voit l'état de son dossier ; **aucun menu de soignant, aucun patient**. Un compte qui n'a que ce rôle arrive directement sur cet écran.
10. **Professionnels à vérifier** (rôle `verification-professionnels`, ADR-0026 ; écran chargé à la demande, relais `/api/documents`) : liste des candidats dont le dossier attend une décision ; dossier (nom donné au recrutement, déclaration, décisions passées) et pièces, ouvertes une à une avec « Voir » (**chaque ouverture est enregistrée dans le dossier**, photos gardées en mémoire le temps de l'écran) ; décision par listes fermées : pour chacun des quatre points (identité, diplôme, inscription, spécialité), la source consultée, sa date et « conforme » ; « Vérifié » avec la période de validité de l'inscription, « Refusé » avec un motif, ou « À compléter » avec les pièces à refaire ; préparer puis confirmer (deux clics). Le service refuse le dossier d'un candidat que la personne a recruté. Un compte qui n'a que ce rôle arrive directement sur cet écran. Section « Professionnels vérifiés » (étape 5) : fin de validité de chacun, l'échéance la plus proche d'abord (« échéance dans moins de 30 jours ») ; « Suspendre » avec un motif de la liste (signalement de l'Ordre, plainte confirmée, incident de qualité confirmé), puis « Confirmer la suspension » ; le professionnel perd aussitôt l'accès aux patients et revient dans les dossiers à vérifier.
11. **Sécurité** (rôle `responsable-securite`, plan d'incident ; écran chargé à la demande, 2,8 Ko, relais `/api/identite` et `/api/teleconsultation`) : **accès contestés par les patients** (date du signalement, et pour l'accès en cause : compte Keycloak, rôles, accordé ou refusé, urgence et motif), puis « Voir les traces de ce compte » ; **traces d'un compte** (identifiant Keycloak, depuis 1 h, 24 h, 7 jours ou 30 jours) : chaque trace (type, cible, décision, motif, service) et les dossiers obtenus. Seules des références sont affichées, jamais le contenu d'un dossier ; le service `identite` trace chaque consultation. Un compte qui n'a que ce rôle arrive directement sur cet écran. **Couper un compte compromis** (après sa désactivation dans Keycloak) : « Retirer des téléconsultations en cours » pour un compte Keycloak (repris des traces), « Marquer le compte « coupé » » ou « Rétablir le compte » pour la fiche d'un professionnel (attribut `practitioner_id` du compte) ; chaque action se confirme (deux clics) et son résultat s'affiche.

Aucune donnée de santé n'est affichée ici : le dossier du patient s'ouvre par ses consentements (service `identite`).

## Hors ligne et économie de données

- **Service worker** (`public/sw.js`, identique dans les deux applications, source dans `@mbolo/client-web`) :
  - les fichiers de l'application (noms uniques par version) sont servis **depuis le téléphone** après la première visite : moins de données consommées ;
  - la page est demandée au réseau d'abord, puis servie depuis le téléphone s'il n'y en a pas ;
  - **l'API et la connexion (Keycloak) ne sont jamais mises en cache** (données personnelles, jetons).
- **Dernière liste de rendez-vous connue** : gardée sur le téléphone réduite à l'identifiant, l'horaire et la durée (ni professionnel, ni patient, ni motif), affichée sans réseau avec sa date de mise à jour, **effacée à la déconnexion**.
- Service worker actif seulement dans l'application construite (`pnpm build`), pas en développement.

## Textes et langues (ADR-0025)

Les textes affichés sont rangés dans un catalogue (`src/textes-fr.ts`, fonction `t()` de `@mbolo/client-web`, clés typées, pluriels par `Intl.PluralRules`), comme dans l'application patient. Tous les écrans sont passés au catalogue : ceux de `app.tsx` (menu, rendez-vous, report, créneaux, dossier du patient et compte-rendu ; le texte écrit par le professionnel s'affiche tel quel), et les écrans chargés à la demande, chacun avec son catalogue chargé avec lui (`textes-fr-verification.ts` pour les vérifications et les numéros perdus, qui partagent l'identité et les photos ; `textes-fr-remboursements.ts` ; `textes-fr-assistance.ts`, dont les étapes de rappel sont une procédure de sécurité à traduire sans en changer l'ordre). Les tests vérifient que chaque clé est utilisée et qu'une clé n'appartient qu'à un seul catalogue. Seul le français existe : l'anglais, pour les professionnels venus du monde entier, attend la décision du porteur de projet (ADR-0025, question 2). Les pictogrammes SVG des actions clés (`Picto`) remplacent les émojis du rendez-vous et de la vidéo.

## Déploiement dans un autre pays

Mêmes variables que l'application patient (`VITE_KEYCLOAK_ISSUER`, `VITE_KEYCLOAK_CLIENT`, défaut `mbolo-app-pro`, `VITE_FUSEAU`, `VITE_LANGUE`, `VITE_NOM_ASSURANCE`, `VITE_WEBRTC_URL`) et même politique de sécurité du contenu. L'heure saisie est convertie en instant selon `VITE_FUSEAU`, heure d'été comprise.

## Lancer

```bash
pnpm --filter @mbolo/app-professionnel build
pnpm --filter @mbolo/app-professionnel preview   # http://localhost:5181
```

## Tests

- **Unitaires** : routes et corps des appels ; conversion date et heure → instant (dans `@mbolo/client-web`).
- **E2E** (`features-gherkin/teleconsultation/espace-professionnel.feature`), vrai navigateur, double authentification :
  - publication de créneaux à l'heure du Gabon, puis retrait ;
  - report d'un rendez-vous sur un de ses créneaux (vérifié dans le dossier) ;
  - patient et médecin se retrouvent, chacun depuis son application.
