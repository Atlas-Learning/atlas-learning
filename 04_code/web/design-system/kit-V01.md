# Atlas Learning · Premières propositions

La vidéo permet une première écoute. Ouvrir Atlas-Studio.html dans un navigateur pour comparer chaque timbre sur le même geste. La planche est autonome, sans appel réseau. Les légendes françaises servent à la revue. Les illustrations ne contiennent aucun texte.

## Le guide

Le guide reprend la silhouette de la tuile. Les deux bras courts permettent d’accueillir, d’écouter et d’encourager sans pointer du doigt. Les deux yeux blancs rappellent les traits latéraux du symbole. Le visage reste dégagé, même en mode nuit grâce à un filet bleu clair. Nom à choisir.

Dans svg/guide, choisir light ou night puis ltr ou rtl. Les fichiers utilisent un canevas transparent de 240 unités. Les groupes portent des noms anglais. Préférer une balise img pour éviter les identifiants en double lors d’une utilisation simultanée.

- young, de la maternelle au Grade 2. Yeux agrandis et coins plus ronds. Les 14 expressions sont disponibles.
- middle, Grades 3 à 8. Même répertoire, à réserver aux moments clés.
- senior, Grades 9 à 12. Emblème sans visage pour le contexte de marque. Aucun personnage en séance.
- tiny. Signe simplifié de 24 px sans membres pour les plus jeunes.

Dans svg/scenes, trois illustrations carrées pour les Grades 3 à 8. Le guide salue sur la prochaine tuile, examine une estimation à la loupe, puis fête une compétence mesurée. La loupe sert à expliquer la brume sur la carte, sans indiquer la justesse d’une réponse. Les illustrations peuvent être retournées. Les cinq tuiles dans svg/tiles sont communes aux deux sens de lecture. Conserver la coche et l’inclinaison des hachures.

## Le son

Les deux séries sont des synthèses originales de résonateurs percutés, en WAV mono PCM 16 bits, 48 kHz. Les noms correspondent à Atlas.sound.play(name). Les paramètres sont décrits dans audio/catalogue.json. Dans la vidéo et le MP3, chaque geste débute à la seconde, dans le même ordre pour les deux séries. L’aperçu est légèrement amplifié pour l’écoute comparative.

- 0 à 10 s · Bois. Attaque courte, décroissance rapide.
- 10 à 20 s · Verre. Attaque plus douce, résonance plus longue.
- Premier essai conseillé avec Bois pour les gestes courants, Verre pour unlock, goal et done.

Les hauteurs et départs reprennent la maquette. Pour unlock, les quatre notes du brief restent seules, sans la doublure de mi aigu ajoutée au dernier do dans le code. Pour done, la dernière résonance se termine à 960 ms au lieu de 1 020 ms.

En entraînement uniquement, correct et notYet répondent à l’élève. En mesure, garder submit seul et un état visuel neutre. Ne pas cumuler tap avec un autre son pour le même geste. Prévoir un réglage muet visible, le silence par défaut chez l’adulte et en projection, ainsi qu’un équivalent visuel. Tester sur haut-parleurs de tablette et en classe avant déploiement.

## Périmètre

Cette première série contient 142 SVG en comptant les déclinaisons, 20 WAV, le catalogue, une écoute MP3, une planche HTML et un aperçu MP4. Les mouvements de la vidéo servent à juger le rythme. Les animations Rive ou Lottie, les autres poses, les territoires et les illustrations restantes restent à produire. Aucun changement dans le dépôt ou le design system d’origine.
