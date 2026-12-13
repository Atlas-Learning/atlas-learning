# 12 — Chaîne de l'enseignant : documents → exercices → évaluations (phase I)

Décisions du 2026-12-13, prises avec le fondateur après la phase H (banques de matières). Avancement (2026-12-13) : briques 1 et 2 des figures (I1, I2) et chaîne de dépôt (I3) livrées, voir `04-plan.md`, phase I.

## Principe

Ce qu'Atlas a fait pour ses banques (carte des compétences + exercices à partir de programmes), l'école doit pouvoir le faire elle-même, sans attendre Atlas. L'enseignant ne dépose pas « un programme » : il dépose ce qu'il a — photos de pages de manuel, PDF, Word, captures, CSV, JSON, exercices existants — et obtient des exercices et des évaluations dans l'application.

## Décisions

1. **Dépôt libre, chaîne de traitement côté Atlas** : lecture (l'IA lit images et PDF ; CSV, JSON, Word lus directement) → mise au format unique (énoncé, options, réponse, format, langue, figures, page d'origine) → empreinte de chaque exercice (doublons, y compris reformulés) → rattachement à une compétence Atlas existante → contrôles automatiques (réponse recalculée quand c'est possible, une seule bonne réponse) → aperçu modifiable par l'enseignant.
2. **Aucune nouvelle compétence créée par l'école.** La carte reste unique par matière (invariant 1). Un contenu sans correspondance reste « non rattaché », utilisable en pratique ; Atlas reçoit le signal pour sa feuille de route des banques.
3. **Pas de validation humaine.** Tout ce que l'école produit est utilisable tout de suite, **dans son organisation seulement** (portée « organisation » en plus de « moi seul » et « département »).
4. **Validation par les données, comme garde-fou de qualité** : un exercice que tous les élèves ratent, ou que les meilleurs ratent plus que les autres, est signalé à l'enseignant (réponse attendue probablement fausse).
5. **Les évaluations de l'enseignant comptent dans le dossier de l'élève**, au même titre que le check-in Atlas : c'est l'enseignant qui décide comment il évalue sa classe ; Atlas est le support. Ses séquences (ses questions, dans son ordre) et leurs résultats sont visibles dans la fiche de l'élève.
6. **Mais elles n'entrent pas dans les mesures Atlas** (maîtrise par compétence, plan de la semaine, preuves agrégées) : ni globales, ni de l'école. Les deux circuits restent séparés et tous deux visibles.
7. **Données d'élèves dans les documents** : pas un sujet bloquant. L'enseignant est responsable de ce qu'il dépose ; les écoles savent que l'application passe par des API externes (SSO, IA) et l'acceptent.
8. **Aucun entraînement de modèle sur ce que l'école dépose** (manuels, documents, exercices). À écrire tel quel dans les conditions et sur la page conformité. [À CLARIFIER] formulation exacte avec le juridique (les résultats d'exercices servent à la calibration au sein de l'organisation).
9. **Droits des manuels** : le contenu déposé ne quitte jamais l'organisation et ne remonte jamais dans les banques Atlas.
10. **Agent conversationnel** à côté du formulaire manuel : « voici la page 42, fais 10 questions pour ma 4B, plus faciles, en devoir pour jeudi ». L'échange est écrit. Précision du 2026-12-13 : « l'oral » n'est PAS une conversation avec une voix d'IA ; c'est une autre façon de saisir la demande — la dicter (transcription) ou l'écrire à la main. L'agent répond toujours par écrit. Coûts à optimiser plus tard.
11. **Le réglage IA de l'admin IT** (Q28) active cette chaîne pour l'école.

## Figures (schémas, graphiques, géométrie)

Beaucoup d'exercices reposent sur une figure ; aujourd'hui les questions sont du texte seul. Solution retenue, en quatre briques :

1. **Les questions acceptent des pièces jointes** : liste `assets` dans le contenu (image PNG/JPG/SVG stockée dans l'organisation, aux Émirats), placée dans l'énoncé ou dans une option, avec un texte alternatif EN et AR. Formules en notation mathématique rendue (KaTeX), toujours isolées de gauche à droite dans un énoncé arabe.
2. **Figures des banques Atlas : générées par du code**, comme les questions — des générateurs SVG paramétrés et déterministes (barre de fractions, droite graduée, horloge, polygones et angles, triangle coté, diagramme en barres, repère et droite, cercle et arc). La figure est construite à partir des mêmes nombres que la réponse : elle est juste par construction. Premier usage : remettre les questions visuelles retirées au lot C (« A bar is divided… »).
3. **Figures des documents de l'enseignant : découpées dans l'original.** L'IA repère la zone de la figure dans la page (cadre) ; la chaîne la découpe en image ; l'enseignant ajuste le cadre dans l'aperçu si besoin.
4. **Figures demandées à l'agent : paramètres, pas dessin.** « Un triangle rectangle de côtés 3 et 4 » → l'agent remplit les paramètres d'un générateur SVG de la brique 2. Jamais de modèle de génération d'images pour une figure mathématique (inexact).

## Ordre proposé

1. Pièces jointes et rendu des formules (brique 1), puis générateurs SVG (brique 2).
2. Chaîne de dépôt (tous formats → exercices de l'organisation, doublons, rattachement, aperçu), avec découpe des figures (brique 3).
3. Séquences de l'enseignant (composer, assigner, résultats dans le dossier de l'élève).
4. Signalement des exercices suspects par les données.
5. Agent conversationnel écrit (avec brique 4), avec saisie de la demande par dictée ou à la main.
6. Variantes : transformer un exercice de maths de l'enseignant en générateur.
