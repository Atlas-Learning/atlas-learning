# Relecture de l'arabe — mode d'emploi pour le relecteur

**Le fichier à relire : `relecture-arabe.csv`** (même dossier). Il s'ouvre tel quel dans Excel ou
Google Sheets (UTF-8 avec BOM). Il recense **tout le texte arabe qu'un utilisateur peut voir** dans
Atlas : 1 028 lignes à la date du 2026-12-12.

## Les colonnes

| Colonne | Contenu |
| --- | --- |
| `id` | Référence de la ligne (`AR-0001`…), à citer dans les échanges |
| `catégorie` | Interface, gabarit d'énoncé, libellé de compétence, e-mail, libellé d'alignement, glossaire, phrase générée… |
| `source` | Où le texte vit dans le code (pour l'équipe, pas pour le relecteur) |
| `clé / contexte` | Où le texte s'affiche ; `{n}`, `{code}`, `{la(…)}` sont des emplacements remplis automatiquement (nombre, code, nom de compétence) : **ne pas les traduire ni les déplacer hors de la phrase** |
| `anglais` | Le texte de référence |
| `arabe` | Le texte à relire |
| `priorité` | `1 · jamais relu` (écrit pendant la refonte) ; `2 · antérieur à la refonte` (en place avant, jamais relu non plus par un locuteur natif à notre connaissance) |
| `verdict` | À remplir : `OK` ou `à corriger` |
| `correction proposée` | Le texte arabe corrigé, complet |
| `commentaire` | Libre (registre, terme du programme émirien ou saoudien, ambiguïté…) |

## Par où commencer

1. **Gabarits d'énoncé** (37 lignes) et **options de réponse** (4) : ce sont les questions posées aux
   élèves. Les nombres sont garantis par des tests ; la langue ne l'est pas.
2. **Libellés de compétences** (32) : ils apparaissent sur presque tous les écrans.
3. **Phrases générées** (plan « parce que », tuteur) et **e-mails** (famille, plan de la semaine).
4. **Interface**, priorité 1 d'abord (filtrer la colonne `priorité`).
5. **Glossaire** et **libellés d'alignement** : à valider avec le linguiste qui valide la banque.

Points d'attention : chiffres occidentaux (0–9) partout, comme en classe dans le Golfe ; maths
écrites de gauche à droite à l'intérieur de la phrase arabe ; ton bienveillant, jamais de note ni
de comparaison entre élèves.

## Ce que l'équipe fait des corrections

- Interface et e-mails : correction dans `web/lib/i18n.ts` ou `src/notify/templates.py`.
- Gabarits d'énoncé : correction dans `src/items/arabic_deterministic.py`, puis
  `scripts/regenerate_template.py` crée les nouvelles versions des questions (jamais d'édition
  directe d'une question en base, invariant 2).
- Libellés d'alignement : table fermée de `src/api/views_service.py` et son test.
- Régénérer la feuille après corrections : `cd 04_code && .venv/bin/python scripts/export_arabic_review.py`.

## Phase K (ajout du 2026-12-14)

La feuille compte maintenant 2 877 lignes. Ce qui est nouveau, à relire en priorité 1 :

- **Textes juridiques** (37 lignes, catégorie « Texte juridique ») : conditions d'utilisation, conditions de vente, notice de confidentialité, mentions légales. Ce sont des traductions de l'original français ; elles sont aussi à relire par un avocat.
- **E-mails** de la phase K : lien de connexion, reçu d'AI Pass, facture d'école, crédits ajoutés ou déplacés, invitation d'un collègue, « votre école a rejoint Atlas ».
- **Interface** : inscription et connexion de l'enseignant individuel, cartes des élèves, entrée de l'élève, crédits, AI Pass, compte, crédits d'école, rattachement à l'école.

Régénérer la feuille ne perd rien : la priorité et les colonnes du relecteur sont reprises tant que le texte arabe d'une ligne n'a pas changé.

