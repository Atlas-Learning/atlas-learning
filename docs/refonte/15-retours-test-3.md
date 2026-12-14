# Retours du test 3 (Claude in Chrome, 2026-12-14)

Passage sur les 11 rôles avec la version 2 de `docs/refonte/13-scenarios-par-persona.md`, fenêtre bloquée vers 730 px (format tablette). Chaque retour : corrigé, expliqué (comportement voulu) ou reporté. Les bloquants sont rejoués par l'étape `T3` du parcours navigateur (`e2e/beta_pass.js`).

## Bloquants

| # | Retour | Suite |
|---|---|---|
| U1 | Formules à l'envers en arabe (« 598 ÷ 23 » lu « 23 ÷ 598 », « 9.8 = g », « 8- ») | **Corrigé.** `components/MathText.tsx` isole chaque expression (nombres, fractions, opérateurs, variables, formules chimiques, nombres négatifs) de gauche à droite dans le texte arabe. |
| U2 | `isl01` reçoit des maths, « 25 au plus » | **Corrigé.** Une session libre prend la matière de la classe principale de l'élève ; une matière sans questions en mesure renvoie 409 et l'accueil l'explique. Une session libre s'arrête à 15 questions, comme un check-in. |
| U3 | Journal d'audit : 6 lignes par fiche, « A parent viewed » sans parent, clés brutes, coupé à 50 | **Corrigé.** Une consultation répétée dans les 30 s n'est écrite qu'une fois ; les phrases ne présument plus du rôle ; toute action a une phrase (« Other action » sinon, code en infobulle) ; 200 lignes affichées et le vrai total. |
| U4 | `/parent/<id inconnu>` affiche « [object Object] » | **Corrigé.** Toute erreur sans texte devient le message « introuvable » traduit. |
| U5 | Parcours IA impossible : interrupteur IT « sans effet », assistant utilisable en tapant l'adresse | **Corrigé.** Le texte IT décrit ce que l'interrupteur active (import et assistant des enseignants). Sans IA, l'assistant n'affiche plus de zone de saisie. |
| U6 | Vue coordinateur d'une classe non en lecture seule | **Corrigé.** Pas d'« Add to this week » ni de consigne d'enseignant ; titre « … holds back the most students » et lien « See this week's plan » ; le menu surligne la revue de département. |
| U7 | En-tête enseignant qui déborde à 730 px | **Corrigé.** Navigation en ligne à partir de 1024 px, sinon sur une seconde ligne ; sélecteur de classe tronqué. |
| U8 | Parent, sciences : activité QCM sans ses choix | **Corrigé.** Les choix sont affichés (réponse toujours cachée, comme décidé au test 2). |

## Incohérences

| # | Retour | Suite |
|---|---|---|
| U9 | Décision de novembre « 27 → 0 » alors que 6 élèves restent bloqués | **Corrigé.** Pour le mois en cours, l'effet compte les groupes vivants du plan, comme les priorités. |
| U10 | « 11 skills measured » contre 13/23 et 10/10 au rapport | **Corrigé (libellés).** Accueil : « Skills measured with confidence » ; rapport : « Skills with answers in the period ». Deux questions différentes, nommées. |
| U11 | Groupe PPCM « No wrong answer… » mais « blocked » | **Corrigé (texte).** La légende dit que l'élève est placé là par ses réponses aux compétences voisines ; la leçon ne demande plus d'écouter une erreur qui n'a pas été vue. |
| U12 | « No lesson yet » une seconde avant la leçon | **Corrigé.** Rien n'est affiché tant que la leçon charge. |
| U13 | 4B Islamic Education : textes de mesure, onglets absents, date, « 0 loops closed » | **Corrigé.** Textes propres à une matière sans mesure, onglets Students et Assessments, date de la semaine, ligne des boucles masquée. Statut de licence « No measure yet » au lieu de « Teacher invited ». |
| U14 | « Grade 0 · KG2 », « Kindergarten » ailleurs | **Corrigé.** `gradeLabel` partout : « Kindergarten » / « KG ». |
| U15 | Domaine unique « Other skills » en KG2 et 8A | **Corrigé.** Les domaines des banques de matières (`subject_bank.domain_of`) alimentent la carte de classe et le choix des devoirs. |
| U16 | Refus pas uniformes (`/it` pour l'enseignant, `/student`) ; `prof2` sur `/department/<Al Noor>` | **Corrigé.** Une section interdite au rôle affiche le même refus traduit ; la revue de département exige une portée sur cette école. |
| U17 | Linguiste : « 30 of 100 shown » pour 4 704 | **Corrigé.** Vrai total, et recherche dans les énoncés. |
| U18 | L'élève continue après la fermeture du check-in | **Corrigé.** La réponse suivante est refusée (409) et l'écran dit « This check-in was closed by your teacher ». |
| U19 | Message aux familles « on » mais accès parents « To do » | **Corrigé.** L'étape IT est faite dès qu'un parent est lié (roster ou invitation) ; l'enseignant lit aussi « N of M families have a parent account to read it ». |
| U20 | « This week · 7 December » le 14 | **Corrigé.** Un plan d'une semaine passée s'affiche « Plan from the week of 7 December ». |
| U21 | Formulaire : « Write the question and its answer » alors que la question est écrite | **Corrigé.** Le contrôle dit ce qui manque : la question, ou la réponse. |
| U22 | Fiche élève en sciences : « 38 skills on the fractions pathway », pas de sélecteur de matière | **Corrigé.** « skills in this subject at this level » ; onglets vers les autres classes de l'élève que l'utilisateur peut ouvrir. |
| U23 | Famille « Nothing new unlocked » contre « You unlocked » | **Corrigé (texte).** L'écran de fin dit « Mastered today » ; la famille compte les déblocages prouvés par un re-check. |
| U24 | Dates du 13 et du 14 selon l'écran | **Corrigé.** Les instants s'affichent dans le fuseau du navigateur (plus de conversion UTC forcée). |
| U25 | « 6 loops closed » dans les 12 classes de matières, 18 au pilote | **Corrigé + expliqué.** Les 6 boucles par classe sont réelles (trois semaines × deux actions) ; le pilote compte maintenant toutes les matières de chaque école. |
| U26 | Preuve : suggestions non actionnables, avant le re-check, lien du coordinateur | **Corrigé.** Avant le re-check : « Waiting for the re-check », sans suggestion ; le partage n'est proposé qu'à l'enseignant ; retour vers la classe pour les autres rôles. |
| U27 | 10A : « Estimated for all 7 » alors que chaque élève a une erreur | **Corrigé (texte).** La légende distingue les élèves avec erreur observée et ceux placés par estimation. |
| U28 | Variantes : 2 sur 5, sans arabe, partage changé | **Corrigé.** Le partage reprend celui de l'exercice d'origine ; une note dit combien de variantes Atlas a pu faire et pourquoi (les autres nombres changeaient le type de problème), et que l'arabe n'existe que si l'original en a. |
| U29 | Console : « Mark as done » sans réponse ni confirmation | **Corrigé.** Réponse saisie dans la page (« Send and mark as done » / « Cancel ») ; elle reste affichée sous « Done » et la direction la lit. |
| U30 | Revue : total inchangé après refus, questions qui disparaissent, « 0 responses » après mise en mesure | **Corrigé + expliqué.** La liste est triée par urgence avant la coupe à 500 ; chaque action dit ce qui s'est passé (un signalement refusé laisse la question en file si son arabe attend) ; après mise en mesure : « Starting difficulty from N class answers ». Un exercice partagé au groupe scolaire entre aussi en revue. |
| U31 | Builder ouvert depuis 10B Chemistry sur « Arabic » | **Corrigé.** La matière par défaut est celle de la dernière classe ouverte. |
| U32 | Curriculums « 32 of 627 » ; repères « UAE curriculum » hors maths | **Corrigé + expliqué.** Le total ne compte que les matières que couvre le référentiel (MoE UAE : maths, 141). Les repères des autres matières viennent de l'alignement des banques sur le dataset GCC, une autre source. |
| U33 | Repère du 8A sans trimestre | **Expliqué.** Le dataset ne donne pas le trimestre pour cette unité. |
| U34 | Devoirs de 4B : compétences jusqu'à la 12e | **Corrigé.** `/competencies?classroom_id=` limite au niveau de la classe. |
| U35 | Leçon « Not reviewed yet » vue « Generic demo lesson » | **Corrigé.** L'enseignant lit « Generic demo lesson · Not reviewed yet ». |

## Gênant et cosmétique

| # | Retour | Suite |
|---|---|---|
| U36 | Plusieurs boutons principaux (élève en pause, linguiste, fermeture du check-in, pilotes) | **Corrigé.** « Join » passe en secondaire quand une session est en pause ; « Validate » principal sur la première question seulement ; « Keep it open » principal (option `safeDefault` de `ConfirmDialog`) ; rapport pilote en secondaire. |
| U37 | Aucun retour après « Close anyway », « Undo », devoir créé ou annulé, « Bring into measurement », notifications IT | **Corrigé.** Bandeau de confirmation (`components/Flash.tsx`, `?done=`), message sur la semaine après fermeture, messages de la file de revue, « Saved » sous les interrupteurs IT. |
| U38 | 404 sans bascule de langue | **Corrigé.** |
| U39 | Lignes du plan sans statut | **Corrigé.** « To teach » ou « Taught » sur chaque ligne. |
| U40 | Connexion de démo : 3 élèves par série, liste non triée | **Corrigé.** Tous les élèves, triés par série et numéro, repliés derrière « Show all N students ». |
| U41 | Débordements (barre super admin, détail de revue, tableau des curriculums, mot arabe long) | **Corrigé.** Menu sur plusieurs lignes sous 768 px ; la revue descend au détail sur tablette ; curriculums en une colonne sous 1280 px, tableau défilant ; aperçu qui coupe les mots longs. |
| U42 | Cases des élèves annoncées « on » | **Corrigé.** Nom accessible sur chaque case. |
| U43 | Réponse plus surlignée après changement de langue | **Corrigé.** La même option (même rang) reste choisie. |
| U44 | Onglet « Assessments » perdu au rechargement | **Corrigé.** L'onglet de « My class » est dans l'adresse (`?tab=`). |
| U45 | Super admin sans « Arabic review » ; « Atlas admin » et « Super admin » | **Corrigé.** Entrée ajoutée ; un seul libellé, « Super admin ». |
| U46 | Pluriels arabes (« 1 طلاب », « 16 مهارات », « ينقص 2 من الطلاب ») | **Corrigé.** `arabicCount` dans `fill` accorde le nom après un nombre (1, 2, 3–10, 11–99, centaines) ; les phrases « من الطلاب » sont réécrites. **À relire par le linguiste.** |
| U47 | « 0.2 s » coupé, « 272 ° » | **Corrigé.** Espace insécable entre nombre et unité, degré et pourcentage collés. |
| U48 | Rapport pilote en Markdown brut | **Corrigé.** Titres, puces et gras mis en forme. |
| U49 | Chevron de « Your school's exercises » qui ne tourne pas | **Corrigé.** La rotation et le retournement RTL ne se marchent plus dessus (aussi sur la fiche élève). |
| U50 | Check-in fermé qui dit « enter this code » | **Corrigé.** « This check-in is closed: the code no longer works. » |
| U51 | Menu « Skill » non trié | **Corrigé.** Par niveau, puis par nom dans la langue affichée (formulaire, composition d'évaluation, relecture d'import). |
| U52 | Menu du compte derrière la confirmation de déconnexion | **Corrigé.** Le menu se ferme avant la confirmation. |
| U53 | « 1 students », « Next step : », « 31 of the 30 answers needed », guillemets mélangés, « Fix it in a copy », codes bruts dans la file | **Corrigé.** Pluriels, deux-points, « N answers: enough for Atlas to review it », guillemets typographiques, « Fix in a copy » / « The exercise is correct », libellé de la compétence dans la file. |
| U54 | « Edit group » sans annuler | **Corrigé.** « Cancel » rétablit le groupe tel qu'il était à l'ouverture du mode édition. |
| U55 | Accueil de `phy01` sans « My homework » | **Expliqué.** Les rubriques n'apparaissent que si l'élève a un devoir ou une évaluation. |
| U56 | Pause d'une session libre de `isl01` non reprise | **Expliqué.** La session venait du bug U2 ; une matière sans mesure ne lance plus de session libre. |

## Non testé par l'agent (à faire par une personne)

Inchangé par rapport au test 2 et noté dans `07-tests-beta.md` : suppression d'un élève et export, verrouillage d'un compte, vraie clé sur `/super/ai`, imports de fichiers, `send_family_update.py` et `.demo-outbox`, téléphone, zoom 200 % et parcours au clavier.
