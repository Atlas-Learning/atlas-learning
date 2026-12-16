# 07 — Bucket « tests bêta » (première passe)

Ce qui est livré en code mais n'a pas encore été vérifié par un humain ou en navigateur. À
dérouler d'un bloc lors de la première passe bêta, pas au fil des tickets (décision 2026-10-31 :
« on finit le dev et on passera aux interfaces »).

## Relecture par un locuteur natif

**Feuille de relecture prête : `relecture-arabe.csv`** (mode d'emploi : `relecture-arabe.md`), qui
recense tout le texte arabe visible (interface, énoncés, compétences, e-mails, phrases générées,
glossaire, libellés d'alignement), avec colonnes de verdict. Régénérée par
`scripts/export_arabic_review.py` ; le tableau ci-dessous reste la liste des zones à risque.

| Quoi | Où | Note |
| --- | --- | --- |
| Les 37 gabarits d'énoncé arabes et les 4 options textuelles | `src/items/arabic_deterministic.py` (`_STEMS`, `_OPTIONS`) | Toute correction se fait dans le code puis `scripts/regenerate_template.py` ; la fidélité (nombres, structure) est garantie par test, la langue ne l'est pas |
| Textes AR des maquettes `Main-AR` et `Linguist` | `docs/refonte/maquettes/` | Référence de copy, pas de code |
| Clés i18n ajoutées en phase A (`review.*`, `department.*`, `group.*`, `staff.*`, `curriculum.readonly`) | `web/lib/i18n.ts` | Rédigées sans relecture |
| E-mail `staff_login_email` (partie arabe) | `src/notify/templates.py` | |
| Glossaire EN → AR de l'écran linguiste et clés `ling.check.*` (O4) | `src/items/glossary.py`, `web/lib/i18n.ts` | Termes tirés des gabarits validés ; formes admises à confirmer par le linguiste |
| E-mail `family_update_email` (partie arabe) et clés i18n `family.*` (D4) | `src/notify/templates.py`, `web/lib/i18n.ts` | Rédigés sans relecture |
| Libellés d'alignement arabes vus par les écoles (C3) : « متطلب سابق لـ », « ضمن », « يُدرَّس قبل موعده في منهجكم (…) », suffixe « (تعيين استرشادي) » | `src/api/views_service.py` (`_ALIGNMENT_WORDING_AR`, `_ENRICH_GRADE_WORDING_AR`) | Table fermée ; une correction = modifier la table + `tests/test_curricula.py::test_preview_wording_follows_spec_vocabulary` |
| Clés i18n `curricula.*` (écran O3) et `curriculum.configured.draft` | `web/lib/i18n.ts` | Rédigées sans relecture |
| Clés i18n `department.*` (D1), `evidence.*` et `usage.*` (D2), `group.*` de la vue groupe (D3), `it1.*` et `it2.*` (D5), `tenants.*` (D6), `builder.*`, `library.*`, `exit.*` (phase E) | `web/lib/i18n.ts` | Rédigées sans relecture |
| Leçon d'exemple `MATH.G3.NF.UNIT_FRACTION.v1` (EN) et toute leçon rédigée | `data/lessons/` | Rédaction humaine (Q4) ; l'arabe se pose dans l'outil linguiste |

## Prénoms depuis l'IdP (G0, Q26)

- [ ] Relecture juridique (PDPL) : Atlas garde désormais le prénom de l'élève, tiré de l'IdP de l'école. Libellé `/it/data` : « first name, from the school's sign-in provider ».
- [ ] Sur un vrai tenant Google : le prénom apparaît après la première synchro, avant toute connexion de l'élève.
- [ ] Projection d'un check-in : aucune tuile ne montre de prénom.

## Fondations UI (G1)

- [ ] Relecture arabe des nouveaux libellés (lignes ajoutées à `relecture-arabe.csv`) : rôles cibles (« المسؤول التربوي في أطلس », « المسؤول اللغوي في أطلس », « مسؤول المدرسة », « المسؤول التربوي في المدرسة », « مسؤول تقنية المعلومات », « المسؤول العام »), barre de navigation, sélecteurs de classe et d'enfant, interrupteur (« مفعّل » / « متوقف »).
- [ ] Juger à l'œil la nouvelle palette et les deux gabarits (barre du haut, barre latérale) en EN et en AR, sur ordinateur et téléphone.

## Écrans enseignant (G2)

- [ ] Relecture arabe des nouveaux libellés G2 (lignes `week.*`, `group.*`, `proof.*`, `class.*`, `map.*`, `domain.*`, `profile.*`, `builder.*`, `checkin.*` de `relecture-arabe.csv`), en particulier les titres-phrases (« ابدأ بـ… »), « س1 » sur les tuiles projetées et le vocabulaire « خطوة ناقصة ».
- [ ] Relecture arabe des libellés des lots C et D (retours de test) : glossaire « الخطوة الناقصة », « لم يبدأ » (au lieu de « في الانتظار » / « غائب »), énoncé visuel décrit en mots (`EQUIVALENCE_VISUAL`), option « متساويان », note parent sur la réponse non montrée, retours (« العودة… »).
- [ ] Relecture arabe des libellés du lot E (lignes `lessonreq.*`, `library.*`, `hw.*`, `flag.*`, `support.*`, `people.*`, `familystatus.*`, `it2.doc.request*` de `relecture-arabe.csv`).
- [ ] Lot E en vrai : une direction envoie une demande « Add a class », le super admin la traite depuis la console ; un enseignant relance un devoir et un élève voit le tag sur sa tablette.
- [ ] Regroupement des compétences en domaines sur la carte de classe (`web/lib/domains.ts`) : à valider par l'admin pédagogique, provisoire tant que F4 (multi-matières) n'est pas fait.
- [ ] Un enseignant du pilote suit la boucle complète sur tablette : semaine → groupe → leçon projetée → « Mark as taught » → re-check → preuve, puis la projection du check-in sur vidéoprojecteur (lisibilité au fond de la classe).
- [ ] Juger à l'œil la fiche élève sur téléphone (onglets, boîtes du diagnostic empilées).

## Élève et parent (G3)

- [ ] Relecture arabe des nouveaux libellés G3 (`session.saved` « حُفظت الإجابة », `session.finish`, `join.cta`, `parent.*`), en particulier l'accord des nombres (« 32 مهارات », « 1 مهارات ») et « الخطوة التالية لـ{name} » avec un prénom arabe.
- [ ] Décision produit à confirmer en classe : après validation, l'élève voit « Answer saved » et plus « Nicely done / Good try » (maquette v2). Observer si les élèves de G2–G3 le vivent bien.
- [ ] Un élève rejoint sur tablette avec le clavier numérique : quatre cases, collage du code, retour arrière.
- [x] Question de sortie sans arabe validé dans une session arabe : on la saute (décision du 2026-12-12, `school_items_service.exit_question`).
- [ ] Un parent ouvre le message du mois sur son téléphone, passe d'un enfant à l'autre et ouvre « See more ».

## Direction, coordinateur, groupe (G4)

- [ ] Relecture arabe des nouveaux libellés G4 (`school.*`, `evidence.*`, `usage.*`, `department.*`, `group.*`), en particulier les titres-phrases et « من {n} مَقيسين ».
- [x] Titre de la vue d'ensemble : seulement les compétences du niveau enseigné (décision du 2026-12-12).
- [ ] Le coordinateur relit la revue de département : les effectifs hachurés (plan « en partie estimé ») sont-ils compris ?
- [ ] Imprimer « Preuves par niveau » depuis le navigateur : la page tient sur une ou deux feuilles, sans les boutons.

## IT et équipe Atlas (G5)

- [ ] Relecture arabe des nouveaux libellés G5 (`it5.*`, `audit.*`, `review.*`, `lessons.*`, `ling.*`, `tenants.ind2.*`), en particulier le texte du réglage IA et les phrases du journal d'audit.
- [ ] Le juridique relit le texte du réglage « import IA » (Q24) avant qu'une école l'active.
- [ ] Un admin IT réel parcourt les cinq pages et dit si la mise en place est compréhensible sans aide.
- [ ] Le relecteur Atlas traite un signalement de bout en bout (accepter, rejeter, « More actions ») et juge la liste à plat sans regroupement par gabarit.
- [ ] Le linguiste ajoute une traduction depuis « Add a translation » puis valide.

## Espace super admin (F2)

- [ ] Relecture arabe des libellés `super.*` et `nav.super`, en particulier le bandeau « تطّلع على … بصفتك المسؤول العام ».
- [ ] Toi, en super admin : choisir une école, ouvrir une classe, lancer un check-in, ouvrir un élève, puis vérifier dans « Data and compliance » de l'admin IT que les ouvertures apparaissent.
- [ ] Décider si le super admin doit pouvoir agir (lancer un check-in, marquer une leçon) ou seulement consulter dans une vraie école cliente `[À CLARIFIER]` : aujourd'hui il agit, comme l'API le permettait déjà.

## Console d'administration (F2b)

- [ ] Relecture arabe des libellés `console.*` et `audit.console.*`.
- [ ] Toi, en super admin : créer une organisation de test avec deux écoles, ajouter un admin IT, changer le domaine (la confirmation doit être demandée), verrouiller puis déverrouiller un compte, vérifier que tout apparaît dans l'historique.
- [ ] Recopier un identifiant O-… dans le CRM et vérifier qu'on retrouve l'organisation par la recherche.

## Devoirs maison (F3)

- [ ] Relecture arabe des libellés `hw.*` (« الواجبات المنزلية », « واجباتي », « حدّد واجبًا »).
- [ ] Un enseignant assigne un devoir depuis un groupe (« Set as homework ») puis suit qui l'a fait ; un élève le fait sur téléphone à la maison.
- [ ] Observer si les réponses faites à la maison faussent la mesure (aide d'un parent) : la source `home` permet de baisser leur poids plus tard sans migration (Q23).
- [ ] Rappel aux élèves (notification) avant l'échéance : pas encore fait `[À CLARIFIER]`.

## Multi-matières (F4)

- [ ] Relecture arabe des libellés `super.subject.*` et `console.class.subject`.
- [ ] Le super admin ajoute une matière (« Add a subject » sur `/super`), passe une classe dans cette matière depuis la fiche école de la console, puis la retrouve dans le sélecteur.
- [ ] Une classe passée dans une matière sans programme affiche des vues vides sans erreur (normal jusqu'à l'import, F5).
- [x] Vues école (direction, département, groupe), fiche élève et message famille : une matière à la fois, maths par défaut, sélecteur quand il y en a plusieurs (point 13, 2026-12-14). Reste à vérifier à l'œil par une direction et un parent.

## Import de programmes (F5)

- [ ] Relecture arabe des libellés `imp.*` et `review.src.import`, et des libellés arabes du fichier d'exemple `data/imports/example_science_g4.json` (écrits par l'équipe, jamais relus).
- [ ] Le super admin importe l'exemple de sciences (matière « Science » créée sur `/super`), corrige un libellé, publie, puis retrouve les 8 questions dans la file de revue (source « Imported curricula »).
- [ ] Import par l'IA sur un vrai programme (PDF du ministère ou d'une école) : à faire avec une clé `ANTHROPIC_API_KEY` sur un serveur de test. Non vérifié dans cet environnement (pas de clé, hôte de l'API non autorisé) : seul le faux client des tests a tourné. Vérifier la qualité des compétences proposées, l'arabe, et la durée (synchrone, plusieurs minutes possibles).
- [ ] Un document trop long pour un seul appel renvoie un message clair (« découpez-le par niveau ») : à vérifier sur un vrai programme complet.

## Exercices hors maths (F6)

- [ ] Relecture arabe des libellés `q.*` et `review.src.new`.
- [ ] Un membre de l'équipe pédagogique écrit une question de sciences, un autre l'approuve dans la file de revue, le linguiste valide l'arabe, le super admin l'active ; un élève d'une classe de sciences la reçoit en check-in.
- [ ] « Propose 3 with AI » sur un vrai serveur avec `ANTHROPIC_API_KEY` : qualité des questions, arabe, distracteurs plausibles. Non vérifié ici (pas de clé).
- [x] Formulaire des enseignants hors maths : contrôles selon la matière, sélecteur de matière (2026-12-12).
- [ ] Relecture arabe des libellés `builder.subject`, `builder.check.answer_reviewer` et `ai.*`.
- [ ] Un enseignant d'une classe de sciences écrit un exercice dans le builder : liste de compétences de sciences, aucun « calcul » proposé par Atlas.
- [ ] Clé d'IA : le super admin colle sa vraie clé sur `/super/ai`, « Save and check » doit afficher « Valid » ; l'import depuis un document et « Propose 3 with AI » s'activent. Vérifier ensuite qu'une clé révoquée côté Anthropic passe à « Refused » avec « Check again ».

## Vérification en navigateur (EN et AR, RTL)

| Écran | Route | Compte de test |
| --- | --- | --- |
| O2 file de revue | `/ops/review` | `scripts/onboard_staff.py --role content_reviewer` et un super admin |
| D1 preuves par niveau : trois chiffres, tableau par niveau, pack (affichage, téléchargement JSON, impression), encart « ce que la direction ne voit pas » ; D2 classes et licences : sièges, offre, fin de pilote, statuts d'usage, aucun résultat par classe | `/admin/[schoolId]/report`, `/admin/[schoolId]/classes` | `admin@demo.atlas` ; `group@demo.atlas` pour le rapport |
| P1 famille : résumé en tête (débloqué en or, en cours en ambre, 5 minutes), trajectoire dépliable, mobile, RTL ; aperçu sur la fiche élève E6 ; e-mail mensuel (`scripts/send_family_update.py --dry-run --school <Al Noor>`, puis SMTP factice) | `/parent/[studentId]`, `/teacher/[classroomId]/s/[studentId]` | `parent1@demo.atlas`, `prof@demo.atlas` |
| C1 revue de département : tableau causes × classes (intensité ambre, jamais de rouge), lecture « pattern », actions et effet, décision consignée puis rouverte le mois suivant, sélecteur de mois, miroir RTL de la flèche | `/department/[schoolId]?grade=4` | `coord@demo.atlas` (Al Noor, 4B et 4C) |
| G1 vue groupe : titre selon la cause commune, tableau par école (curriculum, niveaux, classes actives, déblocages par élève, colonne cause commune), « ce que cela suggère », export JSON | `/group/[organizationId]` | `group@demo.atlas` |
| Connexion sans SSO | `/staff/login` → e-mail → `/login/confirm` | un des comptes ci-dessus, SMTP factice |
| I1 : quatre étapes (OIDC + test, source de roster et avertissements actionnables, domaines, accès parents + opt-in famille par école), curriculum en lecture seule, message hebdomadaire ; I2 : où et quoi, rétention, recherche d'élève, export / effacement (confirmation), export du tenant, audit, documents « à venir » | `/it`, `/it/data` | `it@demo.atlas` |
| E1 Cette semaine, E2 check-in projeté (mode plein écran, tuiles sans nom), E3 groupe et leçon (projeter, imprimer, membres), E4 carte de preuve, E5 matrice, E6 fiche élève (fil causal, déblocages) | `/teacher/[classroomId]/week`, `…/checkin/[id]`, `…/actions/[id]`, `…/actions/[id]/proof`, `/teacher/[classroomId]`, `…/s/[studentId]` | enseignant de la démo, parcours complet : check-in → plan → groupe → marquer fait → re-check → preuve |
| S1 rejoindre, S2 session (points de progression, maths LTR dans l'énoncé arabe, « pas de minuteur »), S3 débloqué | `/student/join`, `/student?session=` | 2 comptes élèves de la démo |
| O1 écoles et pilotes : tableau, sélection, édition de l'étape, des dates et des critères, indicateurs, brouillon de rapport (copie) | `/ops/tenants` | `ops@atlas.io` |
| E7 builder : contrôles en direct (essayer l'exemple des bus avec 24 puis 12, un QCM avec 1/2 et 2/4), partage, aperçu ; bibliothèque (avancement vers 30 réponses) ; section exercices sur la page d'une action ; question de sortie en fin de session (élève de 4B) ; passage en mesure depuis la file de revue (`source=school`) | `/teacher/lessons/new`, `/teacher/lessons`, `/teacher/[classroomId]/actions/[id]`, `/student`, `/ops/review` | `prof@demo.atlas`, `eleve20@demo.atlas`, `relecteur@atlas.io` |
| O5 éditeur de leçons et couverture des racines | `/ops/lessons` | relecteur ou super admin |
| O3 curriculums : import d'un CSV (ex. 5 attendus IB), suggestions, édition d'une ligne avec aperçu EN/AR, « no match », publication refusée puis acceptée, dépublication, suppression du brouillon | `/ops/curricula`, `/ops/curricula/[frameworkId]` | `ops@atlas.io` ; vérifier ensuite sur `/it` (it_admin) le bandeau « framework choisi encore en brouillon » après dépublication d'un framework que l'organisation avait choisi (le POST refuse un brouillon), et sur la fiche élève le libellé visible sous le code du standard |

Pré-requis : `make demo-reset` (schéma, référentiel, banque activée avec clés et arabe, leçons, six
semaines de boucle, un compte par persona), puis `OIDC_DEV_LOGIN=1` et `cd web && npm run dev`.
Comptes : `prof@demo.atlas` (4B, Al Noor), `prof2@demo.atlas` (4A, Riverside), `admin@demo.atlas`,
`coord@demo.atlas`, `group@demo.atlas`, `it@demo.atlas`, `ops@atlas.io`, `relecteur@atlas.io`,
`linguiste@atlas.io`, `eleve01@demo.atlas` … `eleve26@demo.atlas`, `parent1@demo.atlas`.

| O4 linguiste : contrôles détaillés par item (la démo a tout validé : régénérer un gabarit pour peupler la file), glossaire | `/linguist` | `linguiste@atlas.io` |

## Passe bêta automatisée — 2026-12-12

Script rejouable : `04_code/e2e/beta_pass.js` (mode d'emploi `04_code/e2e/README.md`). Parcours
réels sur la démo, EN et AR, pour les 14 lignes du tableau ci-dessus : **268 contrôles, 0 échec**
au dernier passage. Elle couvre aussi les trois points d'observation ci-dessous (rouge, projection
anonyme, actions super admin).

| Ligne | Ce que la passe a réellement fait | Résultat |
| --- | --- | --- |
| E1–E6, S1–S3 | « Lancer un check-in » depuis la semaine, code à 4 chiffres, un élève rejoint par l'UI en arabe (points, maths LTR, « pas de minuteur »), un second par l'API, projection plein écran sans nom ni identifiant, clôture → plan, « marquer comme enseignée », « démarrer le re-check », membres re-mesurés, preuve calculée sur les seuls re-mesurés, matrice, fiche élève, écran de fin | ✓ |
| O2 | Relecteur sans action super admin ; super admin ; passage en mesure d'un exercice d'école (seuil abaissé à 15) | ✓ (bug corrigé : action `promote_school` sans libellé ni gestionnaire dans l'UI) |
| D1–D2 | Trois chiffres, pack téléchargé (JSON sans clé par classe ni enseignant), encart, rapport vu par le groupe, classes et licences sans résultat par classe | ✓ |
| P1 | Mobile (iPhone 13) EN et AR, résumé en tête, trajectoire dépliable | ✓ — voir observation 2 |
| C1 | Décision consignée et affichée, sélecteur de mois | ✓ (la réouverture « le mois suivant » est couverte par `tests/test_department.py`) |
| G1 | Export JSON par école, sans classe ni enseignant | ✓ |
| Connexion sans SSO | `/staff/login` → e-mail capté par `EMAIL_OUTBOX_DIR` (nouveau « SMTP factice » de dev) → lien → « Continuer » → session ouverte, EN et AR | ✓ |
| I1–I2 | Opt-in famille basculé et enregistré ; recherche d'élève, export, effacement confirmé ; rétention 30 jours et hébergement UAE (Oracle) affichés | ✓ |
| O1 | Critère ajouté et enregistré, brouillon de rapport sans promesse de gain | ✓ |
| E7 | QCM 1/2 et 2/4 détecté et bloqué, exercice corrigé enregistré et visible dans la bibliothèque | ✓ |
| O3, O4, O5 | Import CSV de 5 attendus, suggestions, publication refusée tant que tout n'est pas revu ; écrans linguiste et leçons EN/AR | ✓ (édition fine d'une ligne O3 et file linguiste peuplée : à faire à la main) |

Corrigé pendant la passe : libellé et gestionnaire de l'action `promote_school` (file de revue) ;
bouton « Retirer » un tuteur en rouge sur la fiche élève (passé en neutre, le rouge est réservé aux
erreurs système) ; libellé arabe « سؤالs » de l'écran de fin (phase E).

Observations à trancher (humain) :
1. Le journal d'audit de `/it/data` affiche les codes d'action techniques (`school.settings`…) :
   lisible par un admin IT, mais pas traduit.
2. **Page famille, vue détaillée** : la carte héritée `RestitutionCard` (variante parent) affiche
   « sur la voie de la préparation SAT » et un **centile** (ex. 51e). Un centile est une comparaison
   avec les autres enfants, contraire à la règle P1 (« aucun classement, aucune comparaison »)
   affichée sur la même page ; « SAT » est par ailleurs peu pertinent pour des élèves G2–G5 du Golfe.
3. Page IT : les erreurs de synchronisation et le dépassement de licence restent en rouge (erreurs
   système, conforme à la charte).

Reste pour les humains : la relecture de l'arabe (première section), le jugement visuel des
captures, et les deux parcours marqués « à la main ».

## Site vitrine (`site/`, atlaslearning.ae)

- [ ] Une fois `app.atlaslearning.ae` en ligne : depuis le site, « Sign in » en anglais puis « تسجيل الدخول » en arabe mènent à la page de connexion de l'app, dans la même langue.
- [x] Adresse `contact@atlaslearning.ae` confirmée en état de marche (2026-12-12) ; le texte provisoire sous l'adresse est retiré.
- [ ] Relecture arabe de tout le site, `تسجيل الدخول` compris (et les libellés du menu : « فتح القائمة », « إغلاق القائمة »).
- [ ] Sur un vrai iPhone (et un Android), en anglais et en arabe : menu de la barre, ouverture, choix d'une section, changement de langue depuis le menu, « Sign in ».
- [ ] Le linguiste tranche trois tournures vues sur les captures : « 28 أشياء » (plutôt « 28 شيئًا ») et « 2 أجزاء » (plutôt « جزأين ») dans les gabarits d'énoncé, et le sens de lecture de « 1/ب » dans le libellé `MATH.G3.NF.UNIT_FRACTION`.

## Points à observer pendant la passe

- Aucun rouge pour une lacune ; hachure pour l'estimé (invariant 9).
- Aucun nom d'élève sur un écran projeté (invariant 5) — à vérifier dès les écrans de la phase B.
- Les actions réservées au super admin n'apparaissent pas pour le relecteur (O2).

## Banques de matières (phase H, 2026-12-13)

- [ ] Évaluateur IA en vrai : clé saisie sur `/super/ai`, « Check with AI » sur `/ops/banks`, lire les questions à corriger.
- [ ] Un fondateur approuve en lot puis met en mesure ; vérifier dans la démo que « 4B Science » sert les questions en anglais et en arabe (arabe provisoire).
- [ ] Relecture de l'arabe des 292 questions de sciences par le linguiste (file « Arabic to validate »).
- [ ] Vérifier le rattachement aux programmes (`data/subjects/SCI.curriculum.json`) pour un pays client, sur le manuel.
- [ ] Maths K-12 : un enseignant de lycée (G10–G12) passe un check-in de sa classe ; vérifier que les questions et le plan restent à son niveau, et la justesse mathématique de 20 questions tirées au hasard par niveau.
- [ ] Relecture de l'arabe des 772 questions de maths K-12 (notation mathématique de gauche à droite dans un énoncé arabe, unités « درهم », « سم »).

## Images et formules (phase I, I1, 2026-12-13)

- [ ] Un enseignant dépose une photo (téléphone) et un SVG dans le formulaire d'exercice ; l'image s'affiche dans l'aperçu, la bibliothèque et chez l'élève, sur tablette.
- [ ] Une formule `$\frac{3}{4}$` ou `$x^2 + 1$` dans un énoncé arabe reste lisible de gauche à droite ; relecture par le linguiste.
- [ ] Lecteur d'écran (VoiceOver) : le texte alternatif de la figure est lu, en anglais et en arabe.
- [ ] Juridique : les images déposées restent dans l'organisation (stockage en base pour l'instant, stockage objet aux Émirats avant la production).
- [ ] Figures générées (I2) : un enseignant juge la lisibilité des 11 figures sur tablette et au vidéoprojecteur ; le linguiste relit les textes alternatifs arabes de `src/items/figure_gen.py` (fonction `_alt`).
- [ ] En arabe, la barre de fractions se remplit de gauche à droite (comme en anglais) : à confirmer avec des enseignants arabophones.

## Chaîne de dépôt (phase I, I3, 2026-12-13)

- [ ] Un enseignant photographie une vraie page de manuel (anglais, puis arabe) et l'importe, avec l'IA activée par l'admin IT et une clé configurée : exercices trouvés, réponses, rattachement aux compétences, figures découpées.
- [ ] Même essai avec un PDF de fiche d'exercices (figures découpées dans la bonne page, recadrage page par page) et un fichier Word.
- [ ] Recadrer une figure à la souris et au doigt (tablette).
- [ ] Un exercice publié en « Mon groupe scolaire » apparaît chez un enseignant de l'école sœur, et pas dans un autre groupe.
- [ ] Juridique : formulation « aucun entraînement de modèle sur vos documents » avant de l'afficher sur la page conformité.

## Séquences de l'enseignant (phase I, I4, 2026-12-13)

- [ ] Un enseignant compose une évaluation de 8 à 10 exercices sur tablette, la réordonne, l'assigne à quelques élèves, puis lit les résultats.
- [ ] Des élèves la passent en classe (anglais et arabe) ; vérifier qu'aucun « juste / faux » n'apparaît et que la reprise après interruption fonctionne.
- [ ] Décider s'il faut proposer aussi les exercices de la banque Atlas dans une séquence, et si l'élève doit voir son score à la fin.

## Exercices suspects (phase I, I5, 2026-12-13)

- [ ] Sur une vraie classe, relever les exercices signalés après deux semaines : vrais problèmes (clé fausse, énoncé ambigu) ou fausses alertes ? Ajuster les seuils de `src/items/suspect.py` si besoin.
- [ ] Un enseignant comprend la note « Check this exercise » et sait corriger dans une copie (anglais et arabe).

## Assistant d'exercices (phase I, I6, 2026-12-13)

- [ ] Avec ta clé et l'IA activée par l'admin IT : demander « 10 questions sur les fractions équivalentes pour ma 4B, deux avec une image », puis « plus faciles », puis publier ; vérifier justesse, niveau et figures.
- [ ] Dictée en anglais et en arabe sur Chrome (ordinateur, Android) et Safari (iPad) ; écriture à la main au doigt et au stylet sur tablette.
- [ ] Joindre une photo de page de manuel et demander des exercices « dans le même esprit ».
- [ ] Juridique : la dictée passe par le service vocal du navigateur (données vocales de l'enseignant hors des Émirats). Valider, ou prévoir une transcription hébergée aux Émirats.

## Toutes les matières, Émirats K-12 (phase H, H4, 2026-12-13)

Contenu rédigé sans expert humain (décision du 2026-12-13) : à relire avant de vendre une matière. Points signalés par la rédaction, banque par banque :

- [ ] **Éducation islamique (`ISL`)** : relecture complète par une personne qualifiée avant toute mise en mesure (bloquée dans le code). Vérifier en priorité les points de jurisprudence (ablutions, prière, jeûne, zakat : avis majoritaire retenu, sans divergences d'écoles), les dates et noms de la sīra, les versets cités (référence sourate et verset exacte, graphie), et que les questions ne portent jamais sur la récitation.
- [ ] **Arabe (`ARA`)** : linguiste — graphies de la hamza, exemples de kināya et d'istiʿāra, écriture prosodique (ʿarūḍ), choix des exemples de grammaire (iʿrāb) par niveau.
- [ ] **Anglais (`ENG`)** : le dataset émirien est mince ; plusieurs sujets viennent de la pratique courante (phonics en KG, temps verbaux) — vérifier la progression par classe.
- [ ] **Sciences 7–12 (`SCI` 7–8, `PHY`, `CHE`, `BIO`)** : termes scientifiques arabes (usage des manuels émiriens), place de certains sujets dans les classes (ex. moles en 10e, génétique en 11e), unités SI.
- [ ] **Études sociales (`SOC`)** : faits datés à revérifier (population, dirigeants, dates de fondation) ; les questions territoriales et politiques disputées ont été volontairement exclues.
- [ ] **Informatique et IA (`ICT`)** : convention « code sur une ligne » dans les énoncés ; faits sur la stratégie et la loi émiriennes de l'IA à revérifier ; 13 compétences sans repère officiel.
- [ ] **Éducation physique (`PE`)** : ordre DRSABCD des premiers secours, numéros d'urgence émiriens (998 ambulance, 999 police, 997 pompiers).
- [ ] **Arts et musique (`ART`)** : certains distracteurs trop évidents ; vocabulaire musical arabe (maqām, īqāʿ).
- [ ] **Études commerciales (`BUS`)** : taux de 9 % (impôt sur les sociétés) et 5 % (TVA) à jour ; questions d'intérêts volontairement évitées (finance islamique).
- [ ] **Sciences de la santé (`HSC`)** : vérifier les valeurs de référence (fréquence cardiaque, tension) avec un professionnel.
- [ ] Toutes les banques : relecture IA sur `/ops/banks` avec la clé de `/super/ai`, puis approbation en lot ; relecture de l'arabe par le linguiste (`relecture-arabe.csv`).
- [x] Une classe de démo par matière (`matieres@demo.atlas`, 2026-12-13) ; scénarios dans `13-scenarios-par-persona.md`.

## Variantes (phase I, I7, 2026-12-13)

- [ ] Un enseignant fait 5 variantes d'un de ses exercices (PPCM, fractions) et juge si elles ont la même difficulté que l'original.

## Repères de programme (2026-12-13)

- [ ] Un enseignant émirien compare 10 repères (classe, trimestre) avec son manuel ; noter les écarts.
- [ ] Donner le calendrier scolaire réel (dates des trimestres) par pays, pour la pastille « This term ».

## Retours du test 2 (2026-12-13)

Détail et suites : `14-retours-test-2.md`. Reste à faire par un humain :

- [ ] Rejouer les scénarios 1.3 et 1.4 (groupe, leçon, re-check, preuve), bloqués au premier passage.
- [ ] Parcours à plusieurs personas (section 11 de `13-scenarios-par-persona.md`), deux onglets côte à côte.
- [ ] Taille tablette et téléphone (outils de développement du navigateur).
- [ ] Télécharger le « evidence pack » et vérifier son contenu.
- [ ] Rapprocher l'ajout / le retrait d'un rôle sur la fiche personne de la console `[À CLARIFIER]` (T44).
- [ ] Glossaire du linguiste pour les autres matières (T49).

## Design system : son, mouvement, images (2026-12-14)

Détail : `15-design-system.md`. Vérifié en navigateur sans tête ; reste à faire par un humain :

- [ ] Écouter les sons sur les tablettes du pilote, en classe et au casque : `select`, `submit`, `join`, `unlock`, `done`. Juger s'ils doivent passer au niveau atténué (`quiet`) en classe entière.
- [ ] Finir une séance élève qui débloque une compétence : la tuile s'anime une fois, un seul son (`unlock`). Finir une séance sans déblocage : coche, son `done`.
- [ ] Bouton muet de la barre élève : coupe tout, reste coupé après rechargement. Aucun son côté enseignant ni sur le check-in projeté.
- [ ] Vibration sur une tablette Android ; rien sur iPhone (attendu).
- [ ] « Mouvement réduit » activé dans le système : pas d'animation, la tuile fixe s'affiche.
- [ ] Illustrations des états vides, de la page d'erreur et de la 404 : relire en arabe (images retournées) et sur fond réel. Associations à juger : semaine sans plan (`planPending`), classe sans donnée (`noCheckIn`), département sans niveau attribué (`denied`), groupe sans école (`noResults`).
- [ ] Favicon et icône sur l'écran d'accueil (iOS, Android).
- [ ] Linguiste : libellés arabes `ds.*` et `sound.*`.
- [ ] Captures du site vitrine refaites (bouton muet côté élève, pictogrammes de matière côté parent) : relire les huit images en EN et en AR.

## Maquettes v3 appliquées (2026-12-14)

Détail et écarts : `17-maquettes-v3-ecarts.md`. Chaque espace a été capturé en anglais, en arabe et sur téléphone ; une partie des captures seulement a été relue à l'œil. Reste à faire par un humain :

- [ ] Parcourir chaque rôle en arabe, écran par écran (les captures arabes des outils enseignant, de l'IT et de la console n'ont pas toutes été regardées).
- [ ] États que la démo ne produit pas : connexion sans mode démo (boutons SSO, aucun fournisseur), « lien envoyé » (staff, parent, linguiste), parent sans rien encore et avec une fratrie, tous les états vides, synchronisation d'annuaire bloquée, dépassement de places, mois passé en lecture seule, élève sous conservation légale.
- [ ] Avec l'IA activée pour une école : fil de l'assistant d'exercices, écriture à la main, recadrage de figure, dépôt lu par l'IA.
- [ ] Élève : une séance qui débloque une tuile (animation, son), la question de sortie, une séance de devoir, une évaluation fermée ; les variantes d'âge avec de vrais comptes de maternelle et de lycée, sur tablette et sur téléphone.
- [ ] Console : dialogue de clôture d'une demande de support, changement de domaine, clé d'IA refusée (pastille danger), relecture d'un import de programme (aucun import dans la démo).
- [ ] Imprimer sur papier le rapport de preuves et une mini-leçon : marges, saut de page.
- [ ] Fiche organisation de la console sur téléphone en arabe : la page dépasse un peu la largeur de l'écran.
- [ ] Sept e-mails : les ouvrir dans de vraies messageries (Gmail, Outlook, téléphone).
- [ ] Linguiste : toutes les clés de `web/lib/i18n-screens/` et l'arabe des e-mails.

## Retours du test 3 (2026-12-14)

Détail et suites : `15-retours-test-3.md`. Reste à faire par un humain :

- [ ] Le linguiste relit l'accord des noms après un nombre (`arabicCount` dans `web/lib/i18n.ts` : طالب واحد، طالبان، 5 طلاب، 16 مهارة…) et les phrases réécrites sans « من الطلاب ».
- [ ] Formules dans une phrase arabe, sur un vrai écran : division, égalité, nombre négatif, équation chimique (U1).
- [ ] Téléphone, zoom à 200 % et parcours au clavier (Tab), que l'agent n'a pas pu faire.
- [ ] Boucle complète à 11 élèves avec re-check (la connexion de démo propose maintenant tous les élèves).
- [ ] Supprimer un élève côté IT après son export, verrouiller un compte, vraie clé sur `/super/ai`, imports de fichiers, `send_family_update.py` et `.demo-outbox`.
- [ ] Projeter un check-in planifié (pas encore démarré) : la consigne dit « Scheduled — start it to get a code » (corrigé le 2026-12-14, non vu à l'écran).

## Retours du test 4 (2026-12-14)

Détail et suites : `17-retours-test-4.md`. Reste à faire par une personne :

- [ ] Page de connexion : le premier clic sur un persona ouvre bien la ligne (non reproduit en automatique, V3).
- [ ] Formules dans une phrase arabe, à l'œil, sur un vrai écran (« g = 9.8 م/ث² », « 598 ÷ 23 ») : vérifié par mesure, à confirmer (V23).
- [ ] Le linguiste relit les nouveaux accords (duel du verbe, « حلقتان مكتملتان », accusatif « أسرةً، مهارةً »).
- [ ] Zoom 200 %, vrai 730 px et mode réduit des animations ; boucle complète du §13 avec 11 élèves.
- [ ] Saisir la vraie clé IA et effacer un élève côté IT (gestes laissés à l'humain).

## Retours du test 5 (2026-12-14)

Détail et suites : `19-retours-test-5.md`. Reste à faire par une personne :

- [ ] Bandeaux de confirmation (« Homework set », « Marked as taught », « Undone », « Assessment assigned ») avec `make demo-up` : ils dépendaient du mode développement (V40).
- [ ] « (g = 9.8 م/ث²) » dans une séance de physique en arabe, à l'œil : la mesure donne le bon ordre (V23, deuxième fois).
- [ ] Exercice « Two school buses » : relecteur (« From schools » → « Bring into measurement »), linguiste (valider l'arabe), relecteur (« Activate »), puis le voir sortir dans un check-in (V5, démo neuve).
- [ ] Accueil élève : Dalil au pied de la tuile « Next » chez un jeune élève, en anglais et en arabe.
- [ ] Saisir la vraie clé IA, puis l'assistant d'exercices et l'import d'une photo (V25).

## Mesure des appels à l'IA (phase K, K0, 2026-12-14)

- **Avec une vraie clé** (la démo n'a que l'IA simulée, sans tokens) : faire quelques demandes à l'assistant, avec et sans page jointe, et lire deux ou trois documents de longueurs différentes ; vérifier sur `/super/ai` que les tokens et le coût par appel apparaissent, et les comparer à la console du fournisseur.
- Comparer le coût par appel réussi aux estimations du brief (environ 0,09 $ par demande, 0,25 $ par document) : c'est ce qui fixe les prix des crédits (Q46).
- Relecture de l'arabe du tableau « AI calls » (clés `ai.usage.*`).

## Identités et sessions (phase K, K1, 2026-12-14)

- **Revue sécurité** de `src/rbac/identity.py`, `src/rbac/sessions.py`, `src/rbac/ratelimit.py` et du retour SSO (`oauth_callback`) par une personne, avant d'ouvrir l'inscription.
- **Avec de vrais fournisseurs** : Google (compte Workspace et compte personnel), Microsoft (compte d'école, compte personnel, locataire tiers). Vérifier la première liaison, la reconnexion, et le refus d'un locataire tiers qui porte l'adresse d'un compte existant.
- **Entra** : ajouter le claim facultatif `xms_edov` à l'inscription de l'application ; vérifier qu'il arrive dans le jeton. Sans lui, la connexion Microsoft est refusée (`unverified`).
- **En production (HTTPS)** : le cookie de session porte bien `Secure` ; le renouvellement passe derrière Caddy.
- **Deux onglets** du même compte laissés ouverts plus d'une heure : aucun n'est déconnecté au réveil.
- Relecture de l'arabe : `login.sso.*`, `console.linked*`, `console.reset*`, `console.sessions`.

## Inscription d'un enseignant individuel (phase K, K2, 2026-12-14)

- **Avec de vrais fournisseurs** : créer un compte avec Google puis avec Microsoft depuis `/signup` ; vérifier le refus d'un e-mail d'une école cliente et le renvoi vers sa connexion.
- **Textes juridiques** : relecture par un avocat de l'original français, puis des traductions anglaise et arabe (`/legal/terms`, `/legal/sales`, `/legal/privacy`, `/legal/notice`). Écarts avec l'application : Q56 à Q62 de `05-questions-ouvertes.md`.
- **Attestation de l'enseignant** : valider la phrase de la seconde case de `/signup`.
- **Bienvenue** : parcourir les niveaux de la maternelle à la 12e et vérifier les matières proposées pour chacun.
- **Ouverture** : `ATLAS_SIGNUP_OPEN=1` seulement quand les crédits (K6) sont en place, l'assistant étant activé d'office pour un enseignant individuel.
- Relecture de l'arabe : clés `ind.*`.

## Lien magique et code (phase K, K3, 2026-12-14)

- **Vraie boîte mail** : demander un lien depuis `/signup` et `/link`, sur Gmail et Outlook ; vérifier l'arrivée hors courrier indésirable, le rendu de l'e-mail en anglais et en arabe, le lien ouvert sur le même appareil, le code tapé sur un autre.
- **Filtre de messagerie** : sur une boîte d'école avec analyse des liens (Defender, Proofpoint), vérifier que le lien fonctionne encore après le passage du filtre.
- **Téléphone** : saisie du code au clavier numérique et collage du code depuis l'e-mail, sur iOS et Android.
- **Revue sécurité** : durée de 15 minutes, 5 essais, limites de débit, et le refus d'un domaine d'école cliente dès la demande (révèle que l'école est cliente).
- Relecture de l'arabe : clés `ind.link.*`, `ind.check.*`, `ind.open.*`, et l'e-mail de connexion.

## Élèves à carte (phase K, K4, 2026-12-14)

- **Vraie caméra** : scanner une carte imprimée avec une tablette Android, un iPad et un téléphone, depuis `/enter` (« Scan my card ») et depuis l'appareil photo ; vérifier la demande d'accès à la caméra et le repli sur l'identifiant.
- **Vraie imprimante** : imprimer 23 cartes (3 feuilles A4), en anglais puis en arabe ; vérifier les marges, la découpe, la lisibilité du QR en noir et blanc et après photocopie.
- **Vrais élèves** : faire entrer une classe de maternelle, une de primaire et une de lycée ; noter où ils butent (saisie de l'identifiant, « Is that you? », « Sign out » à la fin).
- **Vraie liste** : coller une liste d'école et déposer un CSV exporté d'un tableur (Excel, Google Sheets), en anglais et en arabe ; vérifier les prénoms composés et les doublons.
- **Appareil partagé** : vérifier la déconnexion après une heure sans geste, et qu'il ne reste rien du précédent élève.
- **Revue sécurité** : limites d'essais, blocage à 20 codes faux (un tiers peut bloquer une carte), durée de session, code à 6 chiffres.
- **Juridique** : ajouts à la notice (§1, §2, §7, §9), aux CGU (§2) et à l'attestation, écrits sans juriste ; accord de traitement des données à faire écrire (Q63).
- Relecture de l'arabe : clés `cards.*` et `enter.*`, textes de la carte et de la feuille imprimée (`web/components/cards/LoginCard.tsx`, `web/app/teacher/students/cards/page.tsx`).

## Première semaine et matières (phase K, K5, 2026-12-14)

- **Parcours complet d'un vrai enseignant** : de l'inscription au premier check-in en classe, sans aide ; noter où il s'arrête entre les trois étapes.
- **Matières** : ajouter une matière à chaque niveau de la maternelle à la 12e ; vérifier celles qui s'affichent « No questions yet ».
- **Téléphone** : la liste « Add a subject » sur un petit écran, en anglais et en arabe.
- Relecture de l'arabe : clés `start.*` et `grp.*`.

## Crédits IA (phase K, K6, 2026-12-14)

- **Vraie clé d'IA** : passer quelques demandes et un document, vérifier que chaque appel réussi débite le bon nombre de crédits, et qu'une panne du fournisseur (clé retirée, réseau coupé) ne débite rien.
- **Changement de mois** : vérifier le 1er, heure des Émirats, que le forfait revient à 15 sans report, et que `scripts/refill_credits.py` est bien planifié (cron).
- **Deux onglets** : envoyer deux demandes en même temps avec un seul crédit restant, sur Postgres ; une seule doit passer.
- **Arrêt en cours d'appel** : redémarrer le serveur pendant une demande ; le crédit reste débité sans réponse (pas de reprise automatique) : décider d'une reprise.
- **Lecture par de vrais enseignants** : le compteur, le rappel du prix et l'écran « crédits épuisés » se comprennent-ils sans explication ?
- Relecture de l'arabe : clés `cr.*`.

## AI Pass et paiement (phase K, K7, 2026-12-14)

- **Vrai Stripe, clés de test** : un paiement réussi, un refus (carte refusée), un abandon, un paiement en attente ; vérifier les crédits, le reçu par e-mail et le numéro. Rien de cela n'a été joué avec le vrai prestataire.
- **Message rejoué** : renvoyer deux fois le même événement depuis le tableau de bord Stripe ; un seul lot de crédits.
- **Retour avant le message** : couper le webhook, payer, revenir ; la page doit trouver le paiement en interrogeant Stripe.
- **Page de paiement** : en anglais et en arabe, sur téléphone ; nom du vendeur et montant en AED.
- **Reçu** : mentions à faire valider par l'expert-comptable ; impression et PDF.
- **Compréhension** : la case « mise à disposition immédiate, pas de rétractation » est-elle comprise ?
- Relecture de l'arabe : clés `pass.*`, `rcpt.*`, `cr.out.pass*`, et l'e-mail de reçu.
- Liste des actions sur les plateformes : `20-a-faire-hors-code.md`.

## Compte et limites (phase K, K8, 2026-12-14)

- **Suppression sur Postgres** : supprimer un compte qui a servi (élèves, check-ins, exercices, achat) sur une copie de la base de production ; vérifier qu'il ne reste rien, sauf le reçu.
- **Relier Google puis Microsoft** avec de vrais comptes ; vérifier le refus quand l'adresse diffère.
- **Export** : l'ouvrir avec un enseignant ; est-il lisible, manque-t-il quelque chose qu'il attend ?
- **Console** : traiter une demande « Atlas pour mon école » de bout en bout, jusqu'à la réponse par e-mail.
- **Invitation** : arrivée en boîte réelle, hors courrier indésirable ; ton du message à valider.
- **Juridique** : formulation de la suppression (« without refund », reçus gardés) et du message d'invitation à un tiers.
- Relecture de l'arabe : clés `acct.*`, `sch.*`, `lim.*`, `cards.year.*`, et l'e-mail d'invitation.

## Crédits d'une école (phase K, K9, 2026-12-14)

- **Avec une vraie école** : l'admin IT et la direction comprennent-ils la cagnotte, le pass et les transferts sans explication ?
- **Facture et virement** : envoyer une facture, recevoir un virement réel, le constater dans la console ; vérifier le délai et le rapprochement par numéro de facture.
- **Carte, vrai prestataire** : achat de plusieurs pass, reçu au nom de l'établissement.
- **Transferts croisés sur Postgres** : deux personnes déplacent des crédits au même moment ; aucun solde négatif.
- **Fiscal** : mentions de la facture et du reçu d'école, numéro fiscal de l'acheteur, autoliquidation (expert-comptable).
- Relecture de l'arabe : clés `sc.*`, `nav.credits`, `cr.school*`, `cr.out.school*`, et les deux e-mails.

## Rattachement à l'école et arabe (phase K, K11 et K12, 2026-12-14)

- **Rattachement sur Postgres** : rattacher un espace qui a servi (élèves, check-ins, plans, exercices, achat) sur une copie de la base ; vérifier que tout est arrivé dans l'école et que rien ne reste derrière.
- **Connexion par l'école après le rattachement** : l'enseignant se reconnecte avec le fournisseur d'identité de l'école et retrouve sa classe.
- **Vues de la direction** : la classe rattachée apparaît-elle correctement dans les vues de l'école (effectifs, niveaux) ?
- **Élèves** : décider comment rapprocher les élèves venus des cartes de ceux de l'annuaire (non codé).
- **Annonce** : lancer `scripts/notify_school_joined.py --domain …` à l'arrivée d'une école ; arrivée de l'e-mail en boîte réelle.
- **Relecture de l'arabe** : `relecture-arabe.csv`, lignes de priorité 1 ; en premier les textes juridiques, les e-mails et les clés `ind.*`, `cards.*`, `enter.*`, `cr.*`, `pass.*`, `acct.*`, `sch.*`, `sc.*`, `lnk.*`, `card.*`.


## Page d'accueil du site (phase L, L1, 2026-12-14)

- [ ] Relire la page en anglais et en arabe sur un vrai téléphone et un vrai ordinateur (vérifiée ici en 1280 px et 390 px, Chromium seulement).
- [ ] Faire relire l'arabe de la page par la linguiste : les textes hors maquette sont une proposition (offre Atlas One, confidentialité, réponses aux cinq questions).
- [ ] Vérifier que « Get a free class » arrive bien sur l'inscription de l'app en production (`/signup?lang=`), inscription ouverte (`ATLAS_SIGNUP_OPEN=1`), et les liens « Terms » et « Privacy notice » du pied de page (`/legal/terms`, `/legal/privacy`).
- [ ] Relire les réponses aux questions avec l'équipe : couverture des matières et des niveaux, déroulé de la mise en place, « 12-minute lesson », « Sign-in and class lists from Google Workspace ».
- [ ] Décider du délai de réponse annoncé aux écoles et du prix du pilote (Q52) : aucun des deux n'est affiché.
- [ ] Après publication : vérifier l'aperçu de partage (Open Graph) et les données structurées des questions.

## Parcours enseignant du site (phase L, L2, 2026-12-14)

- [ ] En production, cliquer « Get a free class », « Sign in » et « I am a student » depuis le site, en anglais et en arabe : arrivée sur l'app dans la même langue (rejoué ici sur la démo locale seulement).
- [ ] N'ouvrir la page qu'une fois l'inscription ouverte (`ATLAS_SIGNUP_OPEN=1`) : fermée, « Get a free class » mène à un écran « inscription fermée ».
- [ ] Confirmer le prix affiché de l'AI Pass (AED 55, sans mention de taxe) avec l'expert-comptable avant publication.

## Réserver une démo (phase L, L3, 2026-12-14)

- [ ] Avec le vrai lien Calendly : ouvrir `/demo`, presser « See available times », réserver un créneau d'essai, vérifier « Booked. » dans la page et l'invitation reçue (testé ici avec un faux calendrier : Calendly n'est pas joignable depuis l'environnement de développement).
- [ ] Vérifier le cadre Calendly sur téléphone (hauteur, défilement) et en arabe (Calendly choisit lui-même sa langue).
- [ ] Vérifier que le bandeau de cookies de Calendly s'affiche bien dans le cadre.

## Visite en images (phase L, L4, 2026-12-15)

- [ ] Lire `/tour` sur un vrai téléphone : les captures d'écrans larges y sont petites, vérifier que « Tap the image to enlarge it » suffit.
- [ ] Relire les six phrases de la visite avec l'équipe (ce que montre chaque écran) et l'arabe avec la linguiste.
- [ ] Décider quand construire la vraie séance de démonstration sans compte (reportée).

## Textes juridiques et données collectées sur le site (phase L, L5, 2026-12-15)

- [ ] Faire relire par l'avocat les quatre textes et la page `/data` avant publication : ce sont les textes du projet du 14 décembre, traduits sans juriste.
- [ ] Relire `/data` et `/legal/…` sur un vrai téléphone : les tableaux défilent de côté.
- [ ] Après publication, vérifier dans le navigateur (onglet réseau) qu'aucune requête ne part vers un tiers sur l'accueil, `/tour`, `/data` et `/legal/…`.

## Connecteur d'assistants : autorisation (phase J, J1, 2026-12-15)

- [ ] Revue sécurité humaine de `src/rbac/connector.py`, `src/api/routers/connector.py` et `deps.get_connector` avant toute ouverture : c'est du code d'autorisation écrit et relu par une seule main.
- [ ] Ajouter le connecteur dans un vrai assistant (Claude d'abord) avec l'adresse de production : découverte, écran d'accord, retour. Rien n'a été essayé avec un vrai client ; le parcours navigateur (`e2e/connector_pass.js`) joue le rôle de l'assistant.
- [ ] Vérifier en production que `https://<app>/.well-known/oauth-authorization-server/api` et `https://<app>/.well-known/oauth-protected-resource/api/mcp` répondent (règle Caddy ajoutée, non essayée).
- [ ] Rejouer les tests du connecteur sur Postgres (jetons en concurrence : deux renouvellements simultanés).
- [ ] Relire les textes de l'écran d'accord avec l'avocat (ce que l'assistant peut et ne peut pas faire, phrase sur les conditions du fournisseur) et l'arabe avec la linguiste.
- [ ] Écran d'accord après une connexion par lien magique ouvert dans un autre onglet : le retour à la demande ne se fait pas ; l'enseignant doit relancer depuis son assistant.

## Connecteur d'assistants : outils (phase J, J2, 2026-12-15)

- [ ] Avec un vrai assistant : « prépare cinq exercices sur … pour ma classe … » jusqu'au brouillon dans Atlas ; noter si l'assistant comprend les erreurs renvoyées et se corrige seul.
- [ ] Vérifier que l'assistant ne demande pas à l'enseignant de coller une liste d'élèves (les instructions du serveur le lui interdisent, mais c'est lui qui les suit).
- [ ] Relire le bandeau « Your assistant sent this draft… » en anglais et en arabe ; la pastille « Skill suggested by AI » désigne ici l'assistant de l'enseignant, pas Atlas : à confirmer.
- [ ] Tester une matière à nombreuses compétences (plus de 200) : taille de la réponse de `list_skills` avec `all_grades`.

## Connecteur d'assistants : distribution (phase J, J3, 2026-12-15)

- [ ] Avec un vrai assistant : « distribue-le à ma classe pour jeudi ». Noter s'il demande la classe et l'échéance, s'il montre bien les exercices avec leurs réponses avant d'envoyer, et s'il attend un oui.
- [ ] Vérifier l'e-mail « Assigned to … » dans une vraie boîte (anglais et arabe) et son lien d'annulation.
- [ ] Côté élève : l'évaluation distribuée par l'assistant apparaît et se passe comme une autre.
- [ ] Écran d'approbation (`/connect/assignments/…`) sur téléphone, en arabe, avec un exercice à choix multiples et un énoncé arabe.
- [ ] Deux demandes identiques envoyées en même temps, sur Postgres : une seule assignation.

## Connecteur d'assistants : bilan agrégé (phase J, J4, 2026-12-15)

- [ ] Avis juridique (Q36) sur l'envoi de totaux tirés de réponses d'élèves vers l'assistant de l'enseignant, hébergé hors des Émirats, et sur le réglage autorisé par défaut.
- [ ] Avec un vrai assistant : « comment ma classe a-t-elle réussi ? ». Vérifier qu'il dit clairement quand il n'y a pas assez de réponses, et qu'il n'invente pas de chiffres.
- [ ] Relire le texte du réglage « Assistants can read class totals » en anglais et en arabe.

## Mode sans connecteur (phase J, J5, 2026-12-15)

- [ ] Jouer le parcours avec de vrais assistants sans connecteur (ChatGPT gratuit, Gemini, Copilot) : coller la consigne, demander cinq exercices, coller la réponse. Noter ceux qui n'obéissent pas au format (texte autour, clés renommées) et ajuster la consigne.
- [ ] Coller le bilan d'une évaluation dans un assistant et vérifier qu'il ne prétend pas connaître les élèves.
- [ ] « Copy the brief » et « Copy the summary » sur téléphone et sur Safari (le presse-papiers y est plus strict).
- [ ] Relire la consigne (en anglais seulement : elle est lue par l'assistant) et les textes du bloc en arabe.

## Fournisseurs (phase J, J6, préparé le 2026-12-15)

- [ ] Dérouler `docs/refonte/21-essai-fournisseurs.md` sur Claude, puis ChatGPT, Gemini et Copilot, et remplir la grille.
- [ ] Corriger la page d'aide `/help/assistants` d'après ce que montrent vraiment les menus de chaque assistant ; faire relire l'arabe.
- [ ] Valider le paquet Copilot sur un tenant d'essai (`deploy/copilot-agent/README.md`, « À vérifier »).

## Domaines d'une organisation (phase M, M1, 2026-12-15)

- [ ] Sur un vrai domaine : ajouter le domaine depuis « Sign-in » (IT), créer l'enregistrement TXT chez le registraire, « Check the record » le passe à « Verified » (délai de propagation à noter).
- [ ] Un enseignant individuel dont l'e-mail est sur un domaine secondaire prouvé voit la proposition de rattachement à l'école (K11).
- [ ] Console super admin : « Verified outside Atlas » ; retrait du domaine principal (le suivant devient principal).

## SSO des écoles par le courtier Keycloak (phase M, M2, M3 et M4, 2026-12-15)

Essai automatique : `node e2e/kc_broker.js` (Keycloak local ; l'école OIDC branchée par son IT dans l'écran, l'école SAML par l'outil de l'équipe Atlas). Reste à faire par une personne :

- [ ] Un vrai IT d'école branche son fournisseur SAML (ADFS ou Entra ID en SAML) seul, depuis IT > Sign-in, sans l'aide de l'équipe Atlas : chronométrer (objectif : moins de 30 minutes) et noter où il hésite.
- [ ] Un vrai fournisseur OIDC d'école (Keycloak ou Okta), branché de la même façon ; le secret du client n'apparaît plus nulle part dans Atlas après l'enregistrement.
- [ ] M5 avec un vrai locataire Entra : renseigner son Tenant ID, se connecter par Microsoft avec un compte de l'école (entre), puis avec un compte d'un autre locataire portant une adresse du domaine (refusé, message clair en EN et AR).
- [ ] M5 avec un vrai Google Workspace : cocher le domaine, se connecter par Google (entre), refus d'un compte Google hors Workspace.
- [ ] M5 : « Only these methods » sans Google, puis connexion par Google d'un enseignant de l'école (refusée avec le message « Your school asks you to sign in another way ») ; un parent à l'adresse personnelle n'est pas touché.
- [ ] M5 : création à la première connexion activée pour le domaine du personnel ; un nouvel enseignant arrive sur « Your account is ready », avec un compte enseignant dans la bonne école.
- [ ] M5 avec un vrai Entra : rôle d'application « Teacher » créé sur l'application Atlas et attribué au groupe du personnel ; un enseignant sans compte entre (compte créé), un élève du même domaine est refusé.
- [ ] M5 avec un vrai fournisseur SAML (ADFS, Shibboleth) qui envoie eduPersonAffiliation : mêmes essais ; puis « Deactivate » dans la liste des comptes créés à la première connexion (EN et AR).
- [ ] M5 : lien de portail posé dans Entra My Apps ou dans une application personnalisée Google, ouvert depuis le portail.
- [ ] M7 avec un vrai fournisseur d'école : se déconnecter chez l'école (ou l'IT ferme la session) ; dans Atlas, l'onglet ouvert revient à la connexion à la requête suivante (EN et AR).
- [ ] M7 : « Sign out » dans Atlas, puis « Continue » avec l'e-mail de l'école : le courtier redemande la connexion à l'école (ou l'école la reprend sans mot de passe si sa propre session est encore ouverte, comportement attendu).
- [ ] M8 avec un vrai compte développeur Clever (OIDC activé par le support Clever) : un enseignant du district rattaché entre ; un compte d'un autre district est refusé ; création à la première connexion d'un `user_type` teacher.
- [ ] M8 avec un vrai compte développeur ClassLink : vérifier les champs de « my/info » (`TenantId`, `UserId`, `SourcedId`, `Email`, `Role`) et les portées ; un élève sans e-mail retrouvé par son SourcedId OneRoster ; tuile Atlas dans le LaunchPad.
- [ ] M9 avec un vrai Active Directory d'école (LDAPS, port 636 ouvert à l'adresse de sortie d'Atlas) : compte de lecture, base OU=Staff ; essai de l'IT avec son mot de passe Windows, activation, connexion d'un enseignant ; un compte hors de la base ou du filtre n'entre pas.
- [ ] M6 avec un vrai Entra ID : application d'entreprise « Atlas », provisionnement automatique vers l'URL SCIM et le jeton d'Atlas ; passer le SCIM Validator de Microsoft ; un enseignant ajouté au groupe « Teachers » devient enseignant dans Atlas, retiré du groupe il perd ce rôle, désactivé dans Entra il ne peut plus se connecter.
- [ ] M6 avec Okta : mêmes essais, tests de conformité SCIM d'Okta ; puis retenue des désactivations en masse (désactiver plus de dix comptes d'un coup) et confirmation par l'IT (EN et AR).
- [ ] L'essai « Test with my account » refusé (mauvais compte, domaine d'un autre fournisseur) : la raison affichée est-elle compréhensible pour un IT ? (EN et AR)
- [ ] Page de connexion de Keycloak (identité d'abord, puis redirection) : thème Atlas en anglais et en arabe `[À CLARIFIER]` (aujourd'hui le thème par défaut de Keycloak).
- [ ] Un enseignant sans classe arrive sur « Your account is ready » (EN et AR), puis sur sa semaine après la synchronisation de l'annuaire.
- [ ] « Your school e-mail » avec une adresse Gmail : explication sur la page, aucun détour.

## Classes d'une école sans annuaire (2026-12-16)

- [ ] En production : créer une école de test depuis `/console`, nommer son admin IT, puis dans `/it/classes` créer une classe, ajouter un enseignant (adresse Google réelle) et deux élèves ; l'enseignant se connecte avec « Continue with Google » et voit sa classe.
- [ ] Import CSV réel (export d'un tableur, séparateur virgule puis point-virgule, accents et noms arabes) : vérification, import, relance sans doublon.
- [ ] Un élève ajouté à la main se connecte par la connexion de l'école (Google, Microsoft ou SSO) et rejoint un check-in.
- [ ] Écran relu en arabe par la linguiste (textes `cls.*`, `lib/i18n-screens/classes.ts`).

