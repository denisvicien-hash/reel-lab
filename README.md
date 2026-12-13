# Reel Lab — v0.1

Atelier de montage vertical, sans compte ni serveur de traitement. Tous les médias sont traités dans le navigateur. Les fichiers restent dans la session en cours ; aucun projet n’est enregistré de façon permanente.

## Essayer sur un ordinateur

Dans le dossier du projet, lancer `python3 -m http.server 8080 --directory public` (ou `py -m http.server 8080 --directory public` sous Windows), puis ouvrir `http://localhost:8080` dans Safari ou Chrome. Aucun package npm n’est nécessaire pour ce test.

## Déployer sur Cloudflare Workers

1. Créer un dépôt GitHub nommé `reel-lab` (privé ou public selon préférence) et y placer le contenu de ce dossier (le fichier `wrangler.jsonc` et le dossier `public` à la racine).
2. Dans Cloudflare, créer une application Workers reliée au dépôt GitHub.
3. Laisser la commande de build vide ; commande de déploiement : `npx wrangler deploy` ; répertoire racine `/`. Aucun secret ni binding nécessaire.
4. Sur iPhone, ouvrir l’URL HTTPS du Worker dans Safari. Pour installer : menu Partager → Sur l’écran d’accueil.

## Utilisation

- Importer les photos et vidéos depuis la pellicule, jusqu’à 40 médias. Le tri initial utilise la date de modification fournie par le sélecteur de fichiers, pas la date EXIF de prise de vue ; l’ordre reste modifiable.
- Choisir une ambiance et une durée cible. Le générateur répartit la durée entre les médias sélectionnés en respectant les durées des vidéos. Si les vidéos sont trop courtes ou s’il y a trop de médias, la durée réelle peut différer de la cible. Chaque média apparaît une fois.
- Sélectionner une vignette pour déplacer, supprimer, changer la durée, le début d’une vidéo et le cadrage. « Recomposer » recalcule les durées mais conserve l’ordre et les débuts de vidéos.
- Lancer la lecture. Le montage est silencieux ; ajouter la musique dans Instagram après export.
- Exporter d’abord en 720p, puis essayer 1080p si le premier export est fiable. Le rendu se fait en temps réel : ne pas quitter la page ou éteindre l’écran. La durée et la cadence effectives peuvent légèrement varier. Le navigateur choisit un format MP4 si compatible, sinon propose le WebM uniquement comme test (pas pour Instagram).
- Après export, vérifier la vidéo, puis utiliser Partager / Enregistrer ou Télécharger. L’action exacte d’enregistrement dépend de l’interface de partage et de la compatibilité du navigateur.

## Tests et limites

Tests automatisés avec Chromium de bureau : import de deux JPEG et d’une vidéo MP4 H.264, composition 30 et 15 s, réglages des durées, réorganisation et export de 3 s. Fichiers vérifiés par ffprobe : H.264, 720 × 1280 (~3,04 s) et 1080 × 1920 (~3,04 s), cadence proche de 30 fps. Aucune erreur JavaScript durant ces parcours. Le navigateur de test ne permettait pas la navigation HTTP locale : le test a chargé directement le HTML/CSS/JS dans le navigateur. Le déploiement, le service worker, les médias HEIC/HEVC, l’export long, le partage dans la pellicule et la stabilité sous Safari iOS restent à valider sur appareil réel. Les médias non décodables sont signalés et ignorés. Pas de musique intégrée, de texte, de filtres colorimétriques, ni de sauvegarde du projet dans cette version.


## V0.2 — Montage créatif

- Rythmes variables et durées maximales par style ; la durée cible peut être raccourcie.
- Extraits multiples de vidéos longues si nécessaire, sans dupliquer les fichiers en mémoire.
- Quatre ambiances, variantes de composition, zooms et travellings, transitions sélectives, titre d'ouverture facultatif et couleurs légères.
- La recomposition régénère les plans depuis les médias encore présents et réinitialise les découpes et mouvements personnalisés.
- L'export est toujours silencieux ; aucun calage musical ni analyse IA des scènes. Safari iPhone reste à tester pour cette version.


## V0.3 — Musique de référence

Import local audio/vidéo (décodage Web Audio selon le navigateur), estimation tempo et phase via enveloppe de flux et autocorrélation, grille ajustable, sélection de l'extrait, trois densités de montage. Coupes alignées par programmation dynamique lorsque faisable. La lecture synchronisée et l'export silencieux utilisent une horloge continue ; certains plans peuvent démarrer en retard sur appareil lent. Les fichiers restent locaux. Analyse limitée aux cinq premières minutes, fichier de 100 Mo maximum. La détection n'est pas garantie sur les morceaux à tempo variable ou peu percussifs ; ajustement manuel disponible. Aucun accès au catalogue Instagram. Réutiliser le même passage lors de la publication.


## V0.4

Rythme musical moins dense (2/4/8 temps), accentuation des battements et coupes franches par défaut en présence d'une piste. Aperçu audio via élément HTML audio et WAV local issu de l'extrait décodé. Bibliothèque IndexedDB par projet : médias originaux, musique, plans et paramètres ; sauvegarde automatique et manuelle. Stockage propre à l'origine et au navigateur ; suppression des données du site, pression de stockage ou quota peuvent entraîner une perte. Pas de synchronisation cloud. Les anciens projets de session ne sont pas récupérables après fermeture. Test iPhone nécessaire.


## V0.5

Compositions plein écran, duo, triptyque et incrustation. Les plans secondaires sont des photos, personnalisables par plan. Mix créatif et carnet graphique ; les projets V0.4 gardent leur montage et démarrent en mode classique. L’analyse musicale ajoute une enveloppe RMS relative (fenêtres 0,5 s) et pondère les durées et coupes selon l’énergie et les montées, sans prétendre détecter les sections musicales exactes. Compositions sauvegardées dans les mêmes enregistrements IndexedDB ; aucun changement de schéma. Export vidéo toujours silencieux.


## V0.6

Harmonisation locale et non destructive des photos (statistiques de couleurs et exposition, correction modérée vers la médiane du projet, cache de six images), choix des photos de collage selon la proximité des palettes, compositions carte postale et bande argentique. Les vidéos restent sur leur colorimétrie native hors ambiance globale. Titres par plan et trois typographies partagées. GPX local (tracks/routes XML, segments séparés, distance géodésique et D+ indicatif), plan autonome de trois secondes ou incrustation animée. Pas de fond géographique ni d’envoi externe. GPX, titres et réglages persistés dans le même stockage IndexedDB. La recomposition peut changer les plans et réassocie les annotations aux mêmes identifiants et extraits lorsque présents ; une insertion de carte change la durée jusqu’à recomposition. Tester sur iPhone.


## V0.6.1

Suppression de la bande argentique (les anciens plans de ce type sont affichés en carte postale). Le moteur alloue chaque photo importée au plus une fois : plan principal ou élément de collage ; les compositions réservent les photos libres ou regroupent des plans voisins. Les durées s’adaptent aux médias disponibles, sans boucler les sources ; un extrait par vidéo dans la recomposition automatique. Les choix manuels de photos complémentaires excluent les photos déjà utilisées ailleurs. Les anciens montages à répétitions sont signalés et peuvent être recomposés sans réimporter les originaux. Les fichiers identiques selon nom/taille/date sont refusés à l’import si déjà présents ; pas de détection visuelle des doublons.


## V0.6.2

GPX transparent sur photo ou vidéo, encart semi-transparent ou carte autonome. Position, taille, opacité, couleur, distance, D+, marqueurs et animation réglables par plan. Le tracé se dessine et/ou le point avance selon la distance GPX, pas selon le temps réel de l'activité. Le rendu utilise le même canvas pour l'aperçu et l'export ; la superposition ne modifie ni les durées ni l'audio. Les réglages sont conservés dans le projet et réassociés lors de la recomposition. Les anciens encarts gardent leur position en haut à droite avec les nouveaux réglages par défaut. Sans fond cartographique externe.
