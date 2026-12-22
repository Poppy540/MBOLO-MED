# Scans de sécurité automatiques

> Skill de référence : `scans-securite`. Mis à jour à chaque ajout d'outil ou changement de seuil.

## En place

| Contrôle | Outil | Quand | Bloquant |
|---|---|---|---|
| Secrets dans les fichiers et tout l'historique | gitleaks (règles `.gitleaks.toml`) + pre-commit | Chaque commit et chaque PR | Toute fuite |
| Analyse statique du code (SAST) | Semgrep 1.179.0 installé avec empreintes vérifiées (`scripts/semgrep-requirements.txt`, `pip --require-hashes`), dossiers `security` des règles `semgrep/semgrep-rules` épinglées à un commit, pour TypeScript, JavaScript et Java (`scripts/semgrep.sh`, `.github/workflows/semgrep.yml`) ; fichiers de test exclus ; faux positif marqué `nosemgrep -- <justification>` et relu en PR | Chaque PR, chaque fusion, chaque lundi | Gravité **ERROR ou WARNING** |
| Failles connues des dépendances livrées | `pnpm audit --prod --audit-level high` (job « Dépendances ») | Chaque PR et chaque fusion | Faille **haute ou critique** |
| Failles connues de toutes les dépendances (outils compris) | `pnpm audit --audit-level critical` | Chaque PR et chaque fusion | Faille **critique** |
| Mises à jour disponibles (dont correctifs de sécurité) | Dependabot (`.github/dependabot.yml`) : npm, Maven (extension Keycloak), images docker-compose, actions GitHub | Chaque lundi, et dès qu'une faille est publiée si les alertes sont activées | Non bloquant : une PR par mise à jour, fusionnée après CI verte et revue humaine |
| Garde-fous du dossier médical | Validateur officiel HL7 sur des ressources volontairement invalides (principe n°1, minimisation…) | Chaque PR | Toute régression |

Ces outils interrogent des bases de failles publiques (GitHub Advisory Database, registre npm) ; aucun secret ni donnée n'est envoyé.

### Dépôt privé : CodeQL et revue des dépendances retirés (2026-10-03)

Le dépôt est passé en privé le 2026-10-03. Sur un dépôt privé, GitHub CodeQL et `actions/dependency-review-action` exigent GitHub Code Security (payant) : ils échouaient sur chaque PR. Décision du porteur de projet du 2026-10-03 : garder le dépôt privé et remplacer CodeQL par Semgrep.

- **CodeQL → Semgrep** : même périmètre (failles de sécurité du code), plus le Java de l'extension Keycloak. À la mise en place, Semgrep a trouvé un point réel, corrigé : le déchiffrement AES-GCM des documents fixe désormais la longueur du tag (`authTagLength`, déjà contrôlée avant).
- **Revue des dépendances → `pnpm audit`** : une dépendance npm ajoutée avec une faille connue est déjà refusée par le job « Dépendances » (haute ou critique pour ce qui est livré, critique pour les outils). Les dépendances Maven de l'extension Keycloak ne sont plus contrôlées en CI : elles restent suivies par Dependabot.

## Délais de correction

Une faille connue qui touche un composant livré, ou un serveur de la plateforme (Keycloak, HAPI FHIR, PostgreSQL, LiveKit, Unleash), est corrigée dans ces délais, à compter de sa publication :

| Gravité | Délai | Si aucun correctif n'existe |
|---|---|---|
| Critique | **48 heures** | Mesure de contournement (désactiver la fonction par flag, filtrer au proxy) et alerte immédiate du porteur de projet |
| Haute | **7 jours** | Fiche problématique avec les options et le risque résiduel |
| Modérée | **30 jours** | Inscription ci-dessous, avec la décision |
| Faible | Prochaine mise à jour planifiée | — |

Toute exception est décidée par le porteur de projet et inscrite dans le tableau ci-dessous.

## Failles connues, acceptées temporairement

| Date | Composant | Gravité | Portée | Décision |
|---|---|---|---|---|
| 2026-10-27 | `mcp` 1.29.0 (GHSA-84m7-p3x7-pcfv / CVE-2026-59951, sessions jamais libérées par un serveur MCP en HTTP : épuisement de la mémoire), arrivé par `semgrep` (`scripts/semgrep-requirements.txt`) | Selon l'alerte Dependabot | Non exploitable ici : Semgrep ne sert qu'à analyser notre code en CI (`semgrep scan`), sans jamais lancer de serveur MCP ni ouvrir de port ; rien n'est livré ni exposé. Semgrep, jusqu'à sa dernière version (1.183.0, vérifiée le 2026-11-02), fige `mcp==1.29.0` : impossible de monter sans le casser | **Proposée, décision du porteur de projet attendue** : fermer l'alerte Dependabot comme « risque tolérable » ; réexamen à chaque version de Semgrep (retirer l'exception dès qu'elle accepte `mcp` ≥ 1.30.0) |
| 2026-10-27 | `opentelemetry-api` 1.37.0 (GHSA-xcq7-p3pf-p88h / CVE-2026-114603, en-tête `tracestate` reçu au coût quadratique : déni de service), arrivé par `semgrep` | Selon l'alerte Dependabot | Non exploitable ici : la faille touche un serveur qui reçoit des requêtes HTTP ; Semgrep n'en reçoit aucune, et tourne avec `--metrics off`. Semgrep fige `opentelemetry-api~=1.37.0` | **Proposée, décision du porteur de projet attendue** : même traitement que `mcp` |
| 2026-11-02 | `minimatch` 3.1.5 et 10.2.6 (GHSA-g3hv-75wg-m249, motif de recherche de fichiers qui fait exploser le calcul : déni de service), arrivés par `eslint` et `typescript-eslint` | Modérée | Non exploitable ici : outils de développement, jamais livrés ni exécutés par un service ; les motifs viennent de notre configuration (`eslint.config.mjs`), jamais d'un tiers. Correctif seulement dans `minimatch` 11, hors des plages acceptées par `eslint` (9 et 10 : `^3` et `^10`) ; forcer la version casserait le lint | **Proposée, décision du porteur de projet attendue** : fermer les alertes Dependabot comme « risque tolérable » ; réexamen à chaque version d'`eslint` et de `typescript-eslint` (retirer l'exception dès qu'elles acceptent `minimatch` ≥ 11.0.1) |
| 2026-11-02 | `glob` 13.0.6 (GHSA-3g3m-2fjr-6pw4, parcours de fichiers qui continue après l'abandon demandé par un `AbortSignal`), arrivé par `unleash-client` → `make-fetch-happen` → `cacache` | Modérée | Non exploitable ici : `cacache` n'appelle `glob` que pour vérifier ou vider un cache disque (`verify`, `rm`), et `unleash-client` n'active aucun cache (le test `unleash-sans-cache.test.ts` de `@mbolo/drapeaux` échoue si un cache est activé) ; aucun `AbortSignal` ni chemin venu d'un tiers. Correctif seulement dans `glob` 14, hors de la plage de `cacache` 20 (`^13`) | **Proposée, décision du porteur de projet attendue** : même traitement que `minimatch` ; réexamen à chaque version d'`unleash-client` |
| 2026-12-22 | `css-what` 6.2.2 (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff : sélecteurs CSS très imbriqués qui épuisent la pile, ou relus tels quels), arrivé par `@preact/preset-vite` → `vite-prerender-plugin` → `node-html-parser` → `css-select` 5 | Modérée | Non exploitable ici : sert seulement au pré-rendu de l'application patient pendant `pnpm build`, sur notre propre HTML ; jamais livré ni exécuté sur un téléphone ou un service. Correctif seulement dans `css-what` 8, que seul `css-select` 7 accepte, hors de la plage de `node-html-parser` (`^5`) | **Décidée par le porteur de projet le 2026-12-22** : exception acceptée, alertes Dependabot à fermer comme « risque tolérable » ; réexamen à chaque version de `@preact/preset-vite` (retirer l'exception dès qu'elle accepte `css-what` ≥ 8.1.0) |

## Exceptions levées

| Levée le | Composant | Motif |
|---|---|---|
| 2026-12-22 | `http-cache-semantics` ≤ 4.2.0 (GHSA-ch52-4w7c-c8xp, exception [FP-2026-001](../../control-room/fiches/FP-2026-001.md) du 2026-10-03) | Correctif publié : `http-cache-semantics` 4.3.0 (2026-10-04), dans la plage de `make-fetch-happen` ; il corrige aussi la nouvelle faille haute GHSA-f27v-pv5m-c5g6. Exception retirée de `pnpm.auditConfig` ; le test `unleash-sans-cache.test.ts` reste, il garde l'exception `glob` |

## À venir (avant la vague 1)

- Activer, dans les réglages du dépôt, les **alertes Dependabot** et les **mises à jour de sécurité Dependabot** (porteur de projet) : la PR de correctif est alors ouverte dès la publication d'une faille, sans attendre le lundi.

- Rendre obligatoires, dans la protection de `main`, les contrôles ci-dessus (décision du porteur de projet).
- Analyse des images de conteneurs (Trivy) dès que les services seront empaquetés.
- Analyse dynamique (OWASP ZAP) sur l'environnement de recette.
- Test d'intrusion externe (critère de la vague 0).
- Liste des composants (SBOM) jointe à chaque livraison.
