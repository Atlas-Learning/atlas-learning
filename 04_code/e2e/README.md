# Passe bêta automatisée

`beta_pass.js` déroule les parcours de `docs/refonte/07-tests-beta.md` dans un vrai navigateur
(Playwright, Chromium), en anglais et en arabe, sur la base de démo. À chaque page : aucune clé
i18n brute, aucun gabarit `{x}` non rempli, aucune erreur JS ni API, aucun rouge (invariant 9),
bon sens d'écriture ; plus les contrôles propres à chaque écran (projection sans nom d'élève,
actions super admin invisibles pour le relecteur, pack de preuves sans résultat par classe…).

Elle ne remplace pas la relecture humaine (langue arabe, jugement visuel) : elle la prépare.

```bash
cd 04_code
make demo-reset
OIDC_DEV_LOGIN=1 EMAIL_OUTBOX_DIR=/tmp/atlas-outbox SCHOOL_ITEM_MIN_RESPONSES=15 \
  WEB_BASE_URL=http://127.0.0.1:3000 .venv/bin/uvicorn src.api.app:app --port 8000 &
(cd web && npm run build && npx next start -p 3000) &
node e2e/beta_pass.js /tmp/atlas-beta-shots /tmp/atlas-outbox
```

- `EMAIL_OUTBOX_DIR` : « SMTP factice » de dev (un `.eml` par envoi) pour suivre le lien magique.
- `SCHOOL_ITEM_MIN_RESPONSES=15` : la démo a un exercice d'école à 18 réponses de sortie ; le
  seuil abaissé permet de tester le passage en mesure (le seuil réel reste 30).
- La passe modifie la démo (check-in, décision, élève effacé…) : refaire `make demo-reset` avant
  de la relancer. Playwright doit être installé (`npm i -g playwright` ou celui du poste).
- Résultat : la liste des contrôles en échec sur la sortie, `results.json` et une capture par
  écran et par langue dans le dossier de captures.
