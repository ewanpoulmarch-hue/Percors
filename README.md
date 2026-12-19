# Percors

<img src="public/icons/icon-192.png" width="96" alt="Logo Percors">

Le logo représente une vache béarnaise qui gravit une montagne, sur l'or du Béarn. Comme sur le blason, elle est rouge, avec cornes, collier et clarine bleus.

Percors est une application de sport dans l'esprit de Strava, pour Android et PC. Elle permet de :

- **Enregistrer** une sortie de course, de marche ou de vélo avec le GPS : durée, distance, allure ou vitesse, D+. L'altitude est ensuite recalée sur le RGE ALTI de l'IGN.
- **Générer des parcours en boucle** à partir d'un point de départ, d'une distance et d'un dénivelé positif visés. L'app propose 3 boucles avec leur profil altimétrique.
- **Afficher les cartes du Géoportail** (Plan IGN, photo aérienne, estompage du relief, pentes), OpenTopoMap et, si vous avez une clé Google, **Google Satellite**.
- **Rejouer un parcours en accéléré** de trois façons :
  - **3D relief** : photo aérienne IGN drapée sur le terrain, avec une caméra qui suit le coureur. Aucune clé n'est nécessaire.
  - **Google Earth 3D** : tuiles photoréalistes 3D de Google (clé Google requise).
  - **Recomposition Street View** : l'app enchaîne les panoramas trouvés le long du tracé, orientés dans le sens de la marche (clé Google requise).
- **Statistiques** : temps en mouvement et temps total, allure ou vitesse moyenne et maximale, D+/D−, altitudes minimale et maximale, temps par kilomètre, meilleurs efforts (400 m, 1 km, 5 km, 10 km, semi), répartition du terrain, calories estimées, kilomètres par semaine, graphiques d'altitude et de vitesse.
- **Exercices pour progresser**, adaptés au parcours : course, marche ou vélo, en niveau débutant, régulier ou expert. Les allures sont calculées à partir de votre VMA et les puissances à partir de votre FTP. L'app place chaque séance sur le parcours, par exemple « Côte au km 2,9 : 420 m à 7 % ».
- **Courses d'orientation** construites avec des objets réels du lieu, tirés d'OpenStreetMap. Objets naturels : sources, arbres, rochers, sommets, cascades, points de vue. Objets humains : croix, oratoires, fontaines, chapelles, monuments, bornes. Deux formats : circuit dans l'ordre ou course au score. Les balises sont validées automatiquement par le GPS.
- **Partage** :
  - un lien qui contient toute la trace, sans serveur ni compte : votre ami l'ouvre sur PC ou sur téléphone, voit la carte, les stats et le replay 3D, puis peut l'enregistrer chez lui ;
  - un fichier **GPX**, compatible Strava, Garmin et Komoot ;
  - le partage natif d'Android (WhatsApp, SMS, e-mail, etc.) ;
  - pour l'orientation, un lien « Défier un ami ».

- **Programme d'entraînement** sur 4 semaines, construit à partir de votre niveau, de votre objectif (forme, 10 km, semi, marathon, trail, cyclosportive, montagne…), de votre **temps disponible par semaine** et du nombre de séances. Il répartit l'endurance (environ 80 %), la sortie longue et les séances de qualité (fractionné, seuil, côtes, sweet spot, VO2max), avec vos allures ou vos puissances. Le bouton « Estimer depuis mes activités » propose un niveau et un volume d'après vos sorties. Chaque séance peut générer un parcours adapté.
- **Messages et icônes** : chaque sortie a son fil de discussion, avec une icône au choix et des réponses rapides. Vous pouvez aussi poser des icônes avec une note sur la carte, par exemple 📸 belle vue, ⚠️ passage délicat ou 💧 point d'eau. Tout voyage dans le lien de partage : votre ami répond et vous renvoie son lien, et les deux fils se fusionnent.
- **Photos géolocalisées** : un bouton 📷 pendant l'enregistrement place la photo à votre position GPS. Les photos de la galerie ajoutées après coup sont placées sur la trace d'après leur heure de prise de vue. Elles apparaissent sur la carte, dans une galerie et pendant le replay 3D. Pour les partager, utilisez un fichier `.percors` (trace, messages et photos), que votre ami importe.
- **Chemins absents de l'IGN** : la génération de parcours peut utiliser OpenStreetMap, qui recense de nombreux sentiers. Le mode **« Tracer sur la photo aérienne »** permet de dessiner un chemin visible sur l'orthophoto IGN ou sur Google Satellite, soit « collé au chemin », soit en « tracé libre ».
- **Histoire des lieux en orientation** : les balises et les lieux historiques croisés en chemin reçoivent un commentaire. Il est construit à partir d'OpenStreetMap (nature du lieu, date, inscription, protection Monument historique) et du résumé Wikipédia quand il existe. Pendant la course, une notification s'affiche au passage, avec lecture à voix haute en option. Les lieux rencontrés sont conservés dans le compte rendu de la sortie.
- **Apparence personnalisable** : 6 thèmes, couleur d'accent, mode clair ou sombre, police, taille du texte, densité, arrondis, menu en bas, à gauche ou en haut, et disposition de l'écran d'enregistrement (carte en grand, chiffres en grand ou côte à côte).

- **Cardio et montres connectées** :
  - **Import** des fichiers **FIT** (Garmin, Coros, Suunto, Wahoo, Polar), **TCX** et **GPX** avec fréquence cardiaque, cadence et puissance.
  - **Connexion Bluetooth en direct** d'une ceinture cardio, d'une montre en mode « diffusion FC » ou d'un capteur de puissance vélo. Fonctionne dans Chrome ou Edge sur Android et PC, ainsi que dans l'app Android.
  - **Analyse** : zones de Karvonen calculées avec votre âge, votre FC max et votre FC de repos, temps passé dans chaque zone, dérive cardiaque, charge TRIMP, cadence et puissance.
  - **Adaptation automatique du programme** : le ratio entre la charge des 7 derniers jours et celle des 28 derniers jours réduit le volume en cas de surcharge. L'app vous avertit si vos footings sont trop intenses ou si la dérive cardiaque est élevée sur les sorties longues. Chaque séance affiche ses cibles en bpm.
  - **Envoi des séances à la montre** en fichier FIT « entraînement structuré » : échauffement, répétitions, récupérations et retour au calme, avec des cibles FC, allure ou puissance. Sur une montre Garmin, copiez le fichier dans `GARMIN/NewFiles` par USB. Les parcours s'exportent en GPX.
  - **Mode montre** : écran noir avec de très gros chiffres. Il s'active dans Apparence ou en ouvrant l'adresse `…/?montre`.

Les données restent sur votre appareil, dans le stockage du navigateur ou de l'app. Pour en faire une copie, utilisez Réglages → « Sauvegarder tout ».

---

## 0. Version de démonstration (un seul fichier)

`npm run build:single` produit `dist-single/Percors.html`. Ce fichier s'ouvre en double-cliquant, contient une sortie d'exemple et peut s'envoyer tel quel. Le GPS et les liens de partage n'y fonctionnent qu'en partie : utilisez la version en ligne pour un usage réel.

## 1. Tester tout de suite sur PC

Il faut Node.js 22 ou plus récent.

```bash
npm install
npm run dev
```

Ouvrez ensuite http://localhost:5173. L'adresse « Network » affichée dans le terminal permet aussi de tester depuis un téléphone sur le même Wi-Fi. Attention : sur téléphone, le GPS ne fonctionne qu'en HTTPS. Pour le GPS, passez donc par l'étape 2 ou 3.

## 2. Mettre l'app en ligne pour vos copains (gratuit, avec GitHub Pages)

1. Créez un dépôt sur GitHub et envoyez-y ce dossier.
2. Dans le dépôt, allez dans **Settings → Pages → Source : GitHub Actions**.
3. Chaque `git push` sur `main` publie l'app à l'adresse `https://<votre-compte>.github.io/<depot>/`.

Envoyez ce lien à vos amis. Ils peuvent :

- **sur PC** (Chrome ou Edge), cliquer sur l'icône « Installer » de la barre d'adresse ;
- **sur Android**, ouvrir le menu ⋮ puis choisir « Ajouter à l'écran d'accueil ».

Ils obtiennent alors l'app en plein écran, avec une icône, et elle marche hors-ligne pour les cartes déjà consultées.

## 3. APK Android

**Méthode automatique, sans rien installer :** dans l'onglet *Actions* du dépôt GitHub, lancez **« APK Android »**, puis téléchargez `Percors.apk`. Vous pouvez aussi créer un tag `v1.0.0` : l'APK est alors attaché à une *Release*. Envoyez ce fichier à vos amis et installez-le en autorisant les « sources inconnues ».

**Méthode locale**, avec Node 24 ou plus et Android Studio :

```bash
npm install
npm run android:init     # crée le projet Android et ajoute les permissions GPS
npm run android:open     # ouvre Android Studio → ▶ Run, ou Build → Build APK
```

Après chaque modification du code : `npm run android:sync`.

> **Enregistrement écran éteint.** Dans un navigateur, la web-app garde l'écran allumé pendant l'enregistrement (Wake Lock). Pour enregistrer téléphone verrouillé, ajoutez à l'app Android le plugin `@capacitor-community/background-geolocation`. Le code de suivi se trouve dans `src/lib/tracker.js`.

## 4. Clé Google (facultative)

Sans clé, tout fonctionne avec l'IGN et OpenStreetMap, y compris le replay 3D relief. La clé ajoute **Google Satellite**, **Google Earth 3D** et **Street View**.

1. Sur https://console.cloud.google.com, créez un projet, activez la facturation (il existe un quota gratuit mensuel), puis activez **Maps JavaScript API**, **Map Tiles API** et **Street View**.
2. Créez une clé API et **restreignez-la** à votre domaine GitHub Pages (référents HTTP) et, si vous l'utilisez, à l'app Android.
3. Collez-la dans **Réglages** de l'app. Elle est stockée uniquement sur l'appareil.

Chaque utilisateur saisit sa propre clé. Ne la mettez pas dans le code et ne la partagez pas.

## 5. Services utilisés

| Besoin | Service | Clé |
|---|---|---|
| Fonds de carte | IGN Géoplateforme WMTS (Plan IGN v2, ortho, estompage, pentes), OpenTopoMap | non |
| Recherche d'adresse | IGN géocodage `data.geopf.fr/geocodage` | non |
| Itinéraires à pied | IGN `data.geopf.fr/navigation/itineraire` (BD TOPO, limite de 5 requêtes/s) | non |
| Itinéraires à vélo | OSRM vélo (routing.openstreetmap.de), avec repli sur l'IGN | non |
| Altitudes | IGN `data.geopf.fr/altimetrie` (RGE ALTI en France, couverture mondiale de repli) | non |
| Terrain 3D | Tuiles « terrarium » (AWS Open Data). Si elles sont inaccessibles, le replay passe en 2,5D | non |
| Objets d'orientation | OpenStreetMap via Overpass API (trois serveurs de secours) | non |
| Itinéraires à pied (OSM) | OSRM piéton (routing.openstreetmap.de) | non |
| Histoire des lieux | Tags OpenStreetMap, Wikipédia et Wikidata (textes sous licence CC BY-SA, avec un lien vers l'article) | non |
| Satellite, Earth 3D, Street View | Google Maps Platform | **oui** |

## 6. Comment l'app génère les parcours

1. Elle mesure l'altitude dans 8 directions autour du départ, à 3 distances.
2. Elle oriente les boucles vers le terrain dont le relief correspond au D+ demandé : relief marqué si vous voulez grimper, plat sinon.
3. Elle place 2 à 5 points de passage sur un cercle, calcule l'itinéraire réel sur les chemins et routes, puis **ajuste le rayon** jusqu'à 6 % de la distance visée.
4. Elle calcule le profil IGN de chaque boucle, puis classe les boucles selon l'écart de distance et l'écart de D+. Les boucles trop proches les unes des autres sont écartées.

## 7. D'où viennent les exercices

La bibliothèque se trouve dans `src/lib/training.js`. Elle reprend des principes d'entraînement largement partagés :

- **Course :** 70 à 80 % du volume en endurance fondamentale. Pour un débutant, une seule séance de qualité par semaine, courte et ludique (fartlek, 30/30, 1'/1'), introduite après 2 à 3 mois de pratique régulière. Ensuite : 10 × 400 m, pyramide, 5 × 1000 m, seuil, côtes courtes et longues, sortie longue avec une fin à allure spécifique. Sources : Campus Coach, Decathlon Conseil Sport, Marathons.com, The Running Collective.
- **Vélo :** endurance Z2 avec une cadence de 85 à 95 tr/min, travail d'agilité, sweet spot à 88–94 % de la FTP, seuil 2 × 20 min, VO2max 5 × 4 min, force en côte à cadence basse (50 à 60 tr/min). Sources : TrainerRoad, COROS Coaches, Decathlon.
- **Marche :** marche fondamentale, puis marche rapide (environ 6 km/h), marche fractionnée, marche nordique à 5–7 km/h, montées actives, rando-course. Sources : Decathlon, Polar, Campus Coach.

Pour ajouter vos propres séances, il suffit de modifier le tableau `LIB`.

## 8. Structure

```
src/main.js               interface : 5 écrans, partage, replay
src/lib/geo.js            géodésie, D+, rééchantillonnage
src/lib/services.js       IGN, OSRM, Overpass, Google
src/lib/routegen.js       génération des boucles
src/lib/stats.js          statistiques
src/lib/training.js       exercices et analyse du parcours (côtes, plats)
src/lib/orienteering.js   courses d'orientation
src/lib/replay.js         3D relief, Google Earth 3D, Street View
src/lib/share.js          liens autonomes, GPX, partage natif
src/lib/tracker.js        GPS
src/lib/social.js         messages, icônes, fusion des fils
src/lib/photos.js         photos géolocalisées, fichier .percors
src/lib/history.js        commentaires historiques (OSM + Wikipédia)
src/lib/plan.js           programme hebdomadaire
src/lib/theme.js          thèmes et mise en page
src/lib/fitness.js        zones cardio, dérive, charge, adaptation
src/lib/watchfiles.js     import FIT/TCX, export d'entraînements FIT (SDK officiel Garmin)
src/lib/sensors.js        capteurs Bluetooth (cardio, puissance)
tests/core.test.js        tests (npm test)
```

## Montre : ce qui est possible et ce qui ne l'est pas encore

Percors lit les données de toutes les montres (fichiers FIT, TCX et GPX, Bluetooth en direct) et peut envoyer des séances structurées aux montres Garmin. En revanche, une **application qui tourne sur la montre elle-même** demande un projet natif distinct pour chaque plateforme :

- **Wear OS** : un module Kotlin ajouté au projet Android Capacitor ;
- **Garmin** : une application Connect IQ écrite en Monkey C ;
- **Apple Watch** : une application watchOS en Swift.

Ces projets ne sont pas inclus ici. Le mode montre et l'export FIT couvrent l'usage courant en attendant.

## Limites connues

- Le partage se fait **par lien ou par fichier**. Il n'y a pas de fil d'actualité commun entre amis, car cela demanderait un serveur avec des comptes. On peut l'ajouter plus tard avec Supabase ou Firebase.
- Street View ne couvre que les routes et certains chemins. En forêt, la recomposition n'utilise que les vues disponibles.
- Les calories sont une estimation fondée sur les MET (*Compendium of Physical Activities*).
