# Atlas Learning : brief d'architecture pour Claude Code

À placer à la racine du repo `reCodeYourMom/atlas-learning`, puis lancer Claude Code en mode plan avec : « Lis ATLAS_ARCHITECTURE_BRIEF.md, audite le repo, puis propose un plan d'architecture. Ne code rien avant validation. »

## 1. Ta mission

1. Auditer le code existant : modules, modèle de données, flux d'une session d'évaluation, endroits où un LLM est appelé, tests.
2. Comparer l'existant à l'architecture cible (section 5) et lister les écarts.
3. Proposer un plan de migration par étapes, chaque étape livrable et testée, sans casser la démo actuelle.
4. Attendre ma validation avant toute modification de code.

Livrables attendus (dans `docs/architecture/`) :

* `01-audit.md` : état actuel, schéma des modules, dette identifiée.
* `02-target.md` : architecture cible, frontières entre modules, contrats d'API.
* `03-migration-plan.md` : étapes ordonnées, effort estimé, risques, tests à ajouter.
* `04-open-questions.md` : décisions qui me reviennent.

## 2. Le produit

* Évaluation adaptative K-12 (maths d'abord), écoles privées du GCC (EAU, Arabie saoudite).
* Cœur sans IA : graphe de compétences, algorithme déterministe, moteur Elo (élève et item).
* Objectif : identifier la racine exacte des lacunes et produire une trajectoire de progression vendable.
* Bilingue EN + AR. Le rendu AR est déterministe (37 gabarits, couverture 300/300). Le RTL doit rester correct.
* L'IA sert aujourd'hui uniquement à générer des exercices.
* Go-to-market : B2B top-down vers les directions d'écoles privées (SSO). L'école paie. Le parent reçoit la trajectoire comme un livrable de l'école. L'enseignant est utilisateur, pas acheteur.

État connu (à vérifier dans le repo) : démo en 5 écrans, seed de 3 classes / ~75 élèves / 6-8 semaines d'historique, `make demo-reset`, plus de 460 tests. Docker Compose derrière Caddy. L'étape 5 montre la maîtrise qui évolue en direct pendant une session.

Évolutions déjà voulues :

* Plusieurs curriculums, avec une interface pour en ajouter n'importe lequel.
* Un exercise builder pour les écoles.
* Un espace super admin pour vérifier et corriger les exercices générés.

## 3. Contexte stratégique (décembre 2026)

Ce contexte justifie les choix de la section 4. Les sources sont en bas du document.

* Capacités des modèles. METR (nov. 2026) : la durée des tâches que les agents réussissent une fois sur deux double environ tous les 110 jours (jusqu'à 27 h sur les tâches vérifiables). Sur les tâches de jugement sans retour clair, ils restent derrière les experts humains. Conséquence : générer du contenu et des interfaces devient presque gratuit, alors qu'une mesure qu'il faut défendre ne l'est pas.
* SaaS. Plus de 1 000 Md$ de capitalisation logicielle perdus début février 2026. Les cours se sont ensuite partiellement redressés. Gartner estime à 234 Md$ les dépenses applicatives exposées aux agents. Forrester annonce le passage de la facturation au siège vers la consommation ou le résultat.
* Le précédent edtech. Le chiffre d'affaires de Chegg a baissé d'environ 78 % depuis son pic. Le contenu spécialisé payant se fait remplacer par les assistants généralistes.
* Distribution. Les assistants deviennent des plateformes. Environ 15 000 apps côté ChatGPT et Claude en novembre 2026, via MCP. OpenAI a lancé un plugin K-12 pour enseignants. Alef Education (~2 M d'élèves) propose des outils IA pour enseignants, dont la création d'évaluations.
* Régulation dans le Golfe.
   * La KHDA (Dubaï) impose pour 2026-27 des tests de référence cognitifs, liés au curriculum et de lecture.
   * L'ADEK (Abu Dhabi) impose des évaluations externes. Elle a sanctionné 12 écoles privées pour des notes internes trop éloignées des résultats externes (inflation des notes).
* Marché. Le K-12 privé du GCC représente ~37,6 Md$ en 2026, avec ~83 % d'élèves expatriés (Mordor Intelligence, estimations).

Conclusion : ce qui va devenir une commodité, c'est la génération d'exercices et les tableaux de bord. Ce qui reste défendable, c'est le moteur déterministe, la banque d'items calibrée, l'historique de chaque élève et les preuves exploitables en inspection. L'absence de LLM au moment de l'évaluation est un atout, pas un retard.

## 4. Principes d'architecture (non négociables)

1. Aucun LLM au moment de l'évaluation. Le score, la mise à jour Elo et l'état de maîtrise sont entièrement déterministes et reproductibles : même historique en entrée, même résultat en sortie.
2. Séparer le moteur des interfaces. Le moteur ne dépend d'aucune UI. Toutes les interfaces passent par la même API.
3. Journal d'événements comme source de vérité. Chaque réponse d'élève est un événement immuable (horodatage, item et sa version, réponse, temps, contexte). L'état de maîtrise est une projection recalculable de ce journal.
4. Items versionnés. Un item publié ne se modifie pas : on crée une nouvelle version. Les paramètres Elo sont attachés à la version.
5. IA uniquement en coulisses. Elle produit des brouillons d'items et des suggestions de calibration. Chaque item passe par une validation humaine (super admin ou école) avant publication.
6. Curriculums comme données, pas comme code. Graphe de compétences, prérequis et correspondances entre curriculums sont importables et éditables.
7. Multi-tenant et conformité dès le départ. Isolation par école, rôles (élève, enseignant, direction, parent, super admin), journal d'audit, export et suppression des données d'un élève.
8. Rester simple. Pas de microservices. Un monolithe modulaire avec des frontières claires suffit pour un fondateur seul.

## 5. Architecture cible

```
┌────────────────────────── Moteur (core, sans IA) ──────────────────────────┐
│  Graphe de compétences  │  Moteur Elo  │  Sélection adaptative d'items     │
│  Projection de maîtrise │  Diagnostic de cause racine (prérequis)          │
│  Journal d'événements (append-only)  │  Banque d'items versionnée          │
└──────────────────────────────┬─────────────────────────────────────────────┘
                               │  API interne unique (REST/JSON, OpenAPI)
     ┌──────────────┬──────────┼───────────────┬───────────────────┬──────────────┐
     ▼              ▼          ▼               ▼                   ▼              ▼
 App élève      Console      Serveur MCP    Rapports            Exports        Atelier items
 (évaluation    école        (enseignants   parents/direction   conformité     (IA → brouillon
 contrôlée,     (direction,  via ChatGPT,   (PDF, lien,         (KHDA/ADEK,    → validation
 EN/AR, RTL)    enseignants) Claude, etc.)  WhatsApp)           CSV/PDF)       → publication)
```

Détails attendus dans `02-target.md` :

* Frontières des modules et sens des dépendances : le core ne dépend de rien d'autre.
* Contrats d'API : démarrer une session, servir l'item suivant, soumettre une réponse, état de maîtrise par élève/classe/compétence, trajectoire d'un élève, export.
* Serveur MCP en lecture seule pour commencer : par exemple « lacunes de la classe X sur la compétence Y », « élèves à risque », « trajectoire de l'élève Z ». Jamais de modification des scores via MCP.
* Modèle de données : tenants, utilisateurs/rôles, curriculums, compétences, prérequis, items, versions d'items, événements, projections, rapports.
* Rapport parent : une trajectoire lisible, générée à partir des projections. Un LLM peut rédiger le texte, mais jamais les chiffres.

## 6. Hors périmètre pour l'instant

* Tuteur IA conversationnel pour l'élève (déjà couvert par Alef et les assistants généralistes).
* Vente directe aux parents ou enseignants (pas de B2C, pas de bottom-up).
* Réécriture du frontend tant que le core n'est pas stabilisé.
* Facturation : prévoir seulement le modèle de données d'un abonnement par élève et par an.

## 7. Questions que je veux voir dans `04-open-questions.md`

* Le schéma actuel permet-il un journal d'événements, ou faut-il migrer ? Quel coût ?
* Elo simple ou évolution vers un modèle de type Glicko/IRT ? Quel impact sur la calibration et les tests ?
* Comment représenter les correspondances entre curriculums (britannique, américain, CBSE, ministère EAU) dans le graphe ?
* Quelle stack pour le serveur MCP, cohérente avec la stack existante ?
* Comment rendre les exports alignés sur les exigences KHDA/ADEK sans prétendre remplacer les tests de référence agréés (GL, NWEA MAP, ACER) ?
* Que faut-il garder de la démo actuelle tel quel pour ne pas bloquer les rendez-vous commerciaux ?

## Sources

* METR, mise à jour des capacités T4 2026 : https://metr.org/blog/2026-11-20-q4-2026-capability-update/
* Forrester, « SaaS as we know it is dead » : https://www.forrester.com/blogs/saas-as-we-know-it-is-dead-how-to-survive-the-saas-pocalypse
* Salesforce Ben, reprise des valeurs logicielles et chiffre Gartner : https://www.salesforceben.com/its-not-a-saaspocalypse-its-a-metamorphosaas/
* TechTarget, estimation WSJ à 1 600 Md$ : https://www.techtarget.com/it-infrastructure/news/366639662/SaaSpocalypse-Maybe-not-but-SaaS-applications-are-changing
* Chegg, recul de 78 % du chiffre d'affaires : https://fourweekmba.com/ai-chegg-sales-fell-78-from-peak-filing-cites-chatgpt-google/
* OpenAI, plugins éducation : https://openai.com/index/learn-teach-chatgpt-work-codex
* OpenAI, apps dans ChatGPT : https://openai.com/index/introducing-apps-in-chatgpt/
* Nombre d'apps ChatGPT/Claude (nov. 2026) : https://fourweekmba.com/ai-chatgpt-apps-top-15000-after-a-75-jump-in-just-23-days/
* Alef Education, outils IA pour enseignants : https://www.wam.ae/en/article/c1oicr0-alef-education-expands-ai-powered-professional
* Exigences KHDA/ADEK 2026-27 : https://www.tutopiya.com/tools/for-schools/school-blog/evidencing-attainment-progress-khda-adek-inspections-using-assessment/
* ADEK, sanctions pour inflation des notes : https://www.khaleejtimes.com/uae/education/abu-dhabi-schools-crackdown-grade-inflation?amp=1
* Mordor Intelligence, K-12 privé GCC : https://www.mordorintelligence.com/ar/industry-reports/gcc-private-k12-education-market
