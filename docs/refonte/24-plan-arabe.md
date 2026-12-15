# 24 — Plan qualité de l'arabe (2026-12-15)

Demande du fondateur, le 2026-12-15 : que le linguiste puisse corriger directement depuis son espace, que la correction s'applique partout où le texte apparaît, et que l'IA aide à corriger tout l'arabe du produit, en s'appuyant sur un RAG, le linguiste et plusieurs sources. Ce document est le plan ; rien n'est encore codé.

## Le problème aujourd'hui

L'arabe vit à cinq endroits, et chacun se corrige autrement :

| Où | Volume (ordre de grandeur) | Source de vérité | Comment on corrige aujourd'hui |
|---|---|---|---|
| Questions des 14 banques de matières | ~4 700 | `data/subjects/<CODE>.json` | Dans le fichier, puis `seed_subject.py` (nouvelles versions) |
| Questions de maths à gabarit (fractions) | 37 gabarits | `src/items/arabic_deterministic.py` | Dans le code, puis `regenerate_template.py` |
| Questions écrites par les écoles | variable | base | Formulaire « Edit Arabic » du linguiste, question par question |
| Libellés de compétences, leçons, glossaire | quelques centaines | base et `data/lessons/` | Selon le cas |
| Interface et e-mails | ~2 000 chaînes | `web/lib/i18n.ts`, `i18n-screens/`, gabarits d'e-mail | Dans le code |

Conséquences :
- Le formulaire du linguiste modifie une seule question en base. Pour une question de banque, la correction est **écrasée** au prochain `seed_subject.py`, et elle ne touche pas les autres versions ni les questions produites par le même gabarit.
- Le linguiste ne peut pas corriger l'interface ni les e-mails sans passer par l'équipe (`relecture-arabe.csv`).
- Une même faute de terme (par exemple un mot de mathématiques mal choisi) se répète dans des centaines de questions, et se corrige une à une.

## Le principe

**Une correction porte sur la source, pas sur l'item.** Le linguiste corrige ce qu'il voit ; Atlas retrouve d'où vient le texte et applique la correction à la source, puis à tout ce qui en découle. Les règles de `CLAUDE.md` restent vraies : pas d'édition d'item en base pour contourner un gabarit ou une banque, et aucune donnée d'élève n'est envoyée à l'IA (l'IA ne voit que du contenu).

## Étapes

### A1 · Mesurer avant de corriger (1 jour)
- Tirer 200 questions au hasard (toutes matières) et 100 chaînes d'interface ; le linguiste les classe : correct, faute de langue, faute de terme, traduction littérale, sens faux.
- **Fini quand** : on connaît le taux d'erreur de départ par matière et par type. C'est la référence pour juger les étapes suivantes.

### A2 · Correction à la source depuis l'espace linguiste (3 à 4 jours)
- Chaque texte arabe affiché au linguiste porte sa **référence de source** : question de banque (`<CODE>` + identifiant de question), gabarit (`template_key`), item d'école, libellé, leçon, chaîne d'interface (clé i18n).
- Nouvelle table de corrections : source, champ (énoncé, option n, réponse, libellé…), texte avant, texte après, auteur, date, état (proposée, appliquée).
- « Corriger » ouvre l'éditeur complet (énoncé, chaque option, explication), avec l'aperçu élève en arabe et les contrôles automatiques existants (nombres, formules, structure du QCM).
- À la validation :
  - **banque** : la correction est appliquée au fichier `data/subjects/<CODE>.json` par un script (`scripts/apply_ar_corrections.py`), puis `seed_subject.py` crée les nouvelles versions ; une demande de fusion est ouverte pour garder la trace dans le dépôt ;
  - **gabarit de maths** : la correction est rangée comme proposition pour `arabic_deterministic.py` ; un développeur l'applique (le gabarit est du code) ;
  - **item d'école** : appliquée directement, comme aujourd'hui ;
  - **interface et e-mails** : rangée dans un fichier de surcharge `web/lib/i18n-ar-overrides.json`, lu par `fill()` au-dessus de `i18n.ts`, puis reportée dans `i18n.ts` à la fusion suivante.
- Le linguiste voit combien d'endroits la correction touche avant de valider (« s'applique à 37 questions de 3 matières »).
- **Fini quand** : une correction faite dans l'espace linguiste apparaît chez l'élève sans intervention de l'équipe, survit à un `seed_subject.py`, et figure dans l'historique.

### A3 · Glossaire qui s'impose (2 jours)
- Le glossaire (`src/items/glossary.py`) devient la référence des termes par matière et par niveau, éditable par le linguiste.
- Changer un terme propose le remplacement dans tous les textes qui utilisent l'ancien, avec une liste à cocher (jamais un remplacement aveugle).
- Le contrôle « glossaire » devient bloquant pour un terme marqué « obligatoire ».
- **Fini quand** : un terme corrigé une fois est corrigé partout en une validation ; aucun texte nouveau n'utilise un terme marqué « à éviter ».

### A4 · Propositions de l'IA avec un RAG (4 à 5 jours)
- **Ce que voit l'IA** : le texte anglais, l'arabe actuel, la matière et le niveau, et ce que le RAG retrouve. Jamais de donnée d'élève (invariant 2) ; côté équipe Atlas seulement, hors runtime élève.
- **Le RAG, par ordre de confiance** :
  1. les corrections déjà validées par le linguiste (la mémoire de traduction d'Atlas) ;
  2. le glossaire validé ;
  3. les listes officielles de termes publiées par les ministères de l'Éducation du GCC et les référentiels de terminologie arabe des institutions régionales, chargés seulement si leur licence le permet `[À CLARIFIER : sources exactes et licences]` ;
  4. les règles de style d'Atlas (registre, chiffres occidentaux, ponctuation arabe, accords après un nombre, fonctionnement de `fill()`).
- **Ce que fait l'IA** : elle propose une correction avec sa raison et les sources retrouvées ; elle ne change jamais un statut ni un texte. Le linguiste accepte, modifie ou refuse. Ce qu'il accepte entre dans la mémoire (1), donc les propositions suivantes s'améliorent.
- **Par lots** : passe sur toute une banque, les propositions triées par confiance ; le linguiste valide d'abord les plus sûres, en lot, après en avoir vérifié un échantillon.
- Le code part d'`src/items/ai_review.py` (évaluateur IA déjà en place) et de la mesure des appels (K0) pour suivre le coût.
- **Fini quand** : sur l'échantillon de A1, au moins 80 % des propositions de l'IA sont acceptées telles quelles par le linguiste, et le taux d'erreur mesuré baisse de moitié.

### A5 · Interface et e-mails dans le même outil (2 jours)
- Les ~2 000 chaînes de l'interface et les e-mails apparaissent dans l'espace linguiste, avec une capture de l'écran où chacune s'affiche (`e2e/shot.js`) et les emplacements `{n}`, `{name}` protégés.
- Remplace `relecture-arabe.csv`.
- **Fini quand** : le linguiste relit et corrige une chaîne d'interface sans fichier Excel ni développeur.

### A6 · Boucle continue (1 jour)
- Signalement « formulation à revoir » depuis l'app (enseignant, et élève en séance : déjà possible pour les enseignants), qui arrive dans la file du linguiste avec la référence de source.
- Tableau de suivi : textes validés par un humain / total, par matière ; corrections du mois ; taux d'erreur des contrôles d'échantillon trimestriels.
- **Objectifs** : 100 % des chaînes d'interface et des gabarits validés par un humain avant le premier pilote en arabe ; banques : toutes les questions d'une matière validées avant de l'annoncer « en arabe » à une école.

## Ordre proposé

A1 → A2 → A3 → A4, puis A5 et A6. A2 et A3 sont la base : sans correction à la source, les propositions de l'IA (A4) seraient perdues au prochain chargement de banque.

## Éducation islamique

Orientation du 2026-12-15 (à confirmer) : la matière est **masquée** au lancement (ni proposée aux écoles, ni visible des enseignants et des élèves), et remise en place après la revue d'une personne qualifiée. Les corrections de A2 à A4 ne s'y appliquent qu'après cette revue.
