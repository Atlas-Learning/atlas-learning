# Atlas Learning · Kit V02

Livraison du 14 décembre 2026 à partir de la seconde archive de charte. Le kit complète la V01. Les illustrations V01 restent dans leur dossier d’origine. Les dix sons sélectionnés sont repris pour fournir une série audio continue.

## Ouvrir la revue

- Lire Atlas-Revue-V02.pdf pour les proportions, trois noms à tester et l’identité bilingue.
- Ouvrir Atlas-Studio-V02.html localement, dans un navigateur moderne, avec JavaScript activé. Les dessins, animations et fichiers WAV sont intégrés. Choisir un lot, une matière ou un nom de fichier. La bascule RTL concerne les dessins et les gestes. L’outil de revue est en français.
- Regarder Atlas-Apercu-V02.mp4 pour une sélection synchronisée de 18 secondes. L’audio de cette vidéo est amplifié par rapport aux fichiers d’interface.
- Utiliser Couverture.csv pour relier chaque dossier au brief. Inventaire.csv donne les chemins relatifs et empreintes des fichiers. Les nombres incluent les déclinaisons, sans assimiler chaque export à une création distincte.

## Arbitrages de production

La liste des usages prime sur les estimations de volume. Le lot C4 couvre les quinze situations en clair et nuit et dans les deux sens. Les vignettes E2 combinent un objet et le pictogramme du domaine sur le pastel de la matière. Les objets sont des repères graphiques à vérifier avec le contenu réel de la première leçon, sans leur attribuer de valeur pédagogique automatique.

Le nom reste ouvert. Nuqta est le premier choix créatif. Masar et Dalil sont deux pistes de comparaison. Tester leur prononciation en anglais et en arabe et la disponibilité du nom avant adoption.

Les neuf domaines d’éducation islamique et le pictogramme de matière ont été signalés comme validés par le porteur du projet. D3 conserve le croissant approuvé pour la matière et les deux lettres dans les bulles de langue. Ce sont des exceptions propres au système d’icônes existant. Les nouvelles scènes et les neuf domaines restent non figuratifs et sans symbole religieux. Les nouvelles représentations et les textes en arabe restent à relire avant diffusion.

## Intégration de l’image

- Choisir light ou night puis ltr ou rtl quand ces variantes existent. Utiliser un élément img. Les versions déjà retournées ne doivent pas être retournées une seconde fois. Les couleurs des tuiles et les hachures ne remplacent pas un libellé.
- Le guide reste détouré. Un guide discret par écran adulte. Hors séance au lycée, conserver l’emblème senior de V01. Utiliser une alternative textuelle vide pour une image purement décorative.
- B1 contient des tuiles optiquement simplifiées. Les hachures ont été élargies à cette taille. B4 et les motifs de fond occupent le canevas. C1 a un fond transparent pour laisser apparaître la couleur de la page.
- D1, D2 et D3 sont dessinés en encre sur une grille de 24 px. La couleur se règle dans le composant ou par masque CSS. Retourner les chemins directionnels à l’intégration, notamment la déconnexion. Conserver les glyphes de langue, les chiffres et les coches.
- C5 contient les compositions carrées, des en-têtes de 1 200 × 240 avec zone libre pour le contenu localisé et deux cadres A4. F1 contient les tracés définitifs du lettrage pour cette version, sans police à installer. Laisser un quart de la hauteur du symbole de marge. F2 comprend des PNG et des ressources vectorielles Android. Les signatures inversées se posent sur brand-900. F5 propose des fonds de couverture à compléter. Le certificat F7 est un modèle imprimable A4 en anglais et en arabe.

## Mouvement

Les JSON des dossiers A6 et B3 sont des animations Lottie vectorielles à 60 images par seconde. Sélectionner la version claire ou nuit et la tranche d’âge du guide. En arabe, appliquer scaleX(-1) au conteneur du guide uniquement. Le lecteur de revue applique ce miroir à la lecture. Les animations de tuile gardent leur orientation.

En production, idle cligne toutes les cinq secondes. Répéter think seulement pendant une attente et pulse seulement tant que la tuile est la prochaine. Les autres séquences se jouent une fois, sans bloquer la navigation. Ne pas cumuler deux fêtes. Pour prefers-reduced-motion, afficher directement la pose finale et conserver le message. Le déblocage dure 900 ms. L’apparition est calée sur les trames 0 à 19, environ 317 ms jusqu’à la taille finale.

## Son et retour tactile

La série utilise Bois pour les gestes courants et Verre pour les accomplissements et la signature. mistClear est un souffle sans hauteur. Le tableau Sound/catalogue.json donne les notes et les durées. Les 25 événements donnent 29 fichiers sources par intensité, car toggle a deux états et tileAppear a quatre hauteurs. La signature dure 1,5 s et territoryDone 1,45 s. Tous les autres sons durent moins d’une seconde.

Les trois formats sont WAV 48 kHz mono PCM 16 bits, MP3 et AAC en conteneur M4A. La série quiet est atténuée de 12 dB. Les WAV sont les références de durée. Les codecs compressés peuvent ajouter un délai de décodage. La différence de niveau efficace mesurée entre les formats reste inférieure à 0,5 dB sur les signaux décodés et ramenés à la durée source. La perception sur appareil reste à écouter.

Un adaptateur ES facultatif est livré dans Sound/atlas-sound.mjs. Le tester dans une branche de travail avant branchement. Son URL de base est celle du module. Le serveur doit aussi exposer les répertoires standard et quiet. L’appel doit suivre un geste utilisateur. Exemples pour une revue hors projection.

```js
import {createAtlasSound} from './Sound/atlas-sound.mjs'
const sound = createAtlasSound({role:'student', mode:'measure'})
sound.play('submit')
sound.play('toggle', {on:true})
sound.play('tileAppear', {pitch:2})
sound.quiet = true
sound.muted = true
```

Associer un seul événement sonore à chaque geste. Ne pas appeler tap si un événement plus spécifique est prévu. Pendant la mesure, seul submit confirme l’envoi. correct et notYet sont réservés au mode practice. Le son reste coupé par défaut côté adulte et en projection. Fournir une commande muet toujours visible. L’adaptateur ne remplace ni l’interface de contrôle ni le secours synthétique de la V01.

Les six fichiers AHAP sont destinés à Core Haptics. AtlasHaptics.kt propose les six motifs Android avec VibrationEffect et un repli temporel. Déclarer android.permission.VIBRATE et tester les capacités de l’appareil. Respecter les réglages système, ne rien vibrer pour notYet et ne pas vibrer en projection.

## Revue avant déploiement

- Ouvrir les SVG sur les fonds réels de l’application et vérifier les signes de 24 px. Faire relire les textes anglais et arabes, notamment le certificat.
- Essayer les quinze nouveaux sons sur les tablettes du pilote, en classe et au casque, avec les trois groupes d’âge. Vérifier la lisibilité de la consigne après listen. Vérifier que la classe reste silencieuse en projection.
- Compiler la ressource Android, essayer les six motifs sur appareils compatibles, tester mouvement réduit et lecture Lottie dans l’application cible.
- L’inventaire et les contrôles techniques ne constituent ni un test en classe ni une cession contractuelle des droits. Le dépôt et les maquettes d’origine sont inchangés.

## Voix et provenance

Les voix des consignes KG–G2 forment un chantier séparé. Voir Voix.md pour le décompte et le calcul du budget. Les fichiers de ce kit ne contiennent aucune voix.

La V02 reprend les dessins, jetons et enregistrements V01 et le symbole transmis avec la charte. Les logotypes sont composés avec IBM Plex Sans et IBM Plex Sans Arabic 600 issus de IBM/plex. Les titres de la revue utilisent Rubik. Le lecteur Lottie Web est intégré au studio avec sa notice MIT. Les polices et bibliothèques conservent leurs licences respectives.
