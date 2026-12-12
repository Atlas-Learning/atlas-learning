# 07 — Bucket « tests bêta » (première passe)

Ce qui est livré en code mais n'a pas encore été vérifié par un humain ou en navigateur. À
dérouler d'un bloc lors de la première passe bêta, pas au fil des tickets (décision 2026-10-31 :
« on finit le dev et on passera aux interfaces »).

## Relecture par un locuteur natif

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

Passage automatisé fait le 2026-12-12 sur la base de démo (Playwright, 11 écrans × EN/AR) : aucune erreur console ni API, aucune clé i18n brute, `dir` correct. Ce passage ne remplace pas la relecture humaine ci-dessus (langue arabe, jugement visuel).

## Points à observer pendant la passe

- Aucun rouge pour une lacune ; hachure pour l'estimé (invariant 9).
- Aucun nom d'élève sur un écran projeté (invariant 5) — à vérifier dès les écrans de la phase B.
- Les actions réservées au super admin n'apparaissent pas pour le relecteur (O2).
