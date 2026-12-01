# Mboa Ville — prototype socle

Base de départ pour reprendre le développement du jeu **Le Respo Mboa**.
C’est une version volontairement dépouillée : la ville 3D, le temps, les ressources du Respo, les déplacements et les personnages. Il n’y a ni habillage graphique, ni services, ni travail, ni survie.

La version complète précédente reste dans l’historique Git, sous l’étiquette `version-complete`.

## Lancer

```powershell
npm.cmd install
npm.cmd run dev        # serveur de développement
npm.cmd run build      # version distribuable dans dist/
```

## Ce que fait le prototype

- **Ville 3D** (Babylon.js) : chargement de `public/models/mboa-wsp.glb`, caméra limitée autour de la ville, ombres et ciel.
  - Clic gauche + glisser, flèches ou ZQSD : déplacer la vue (Maj pour aller plus vite).
  - Clic molette ou clic droit + glisser : tourner.
  - Molette : zoomer.
- **HUD texte** : niveau et points Respo, argent (Nkap), énergie, humeur, influence, heure, jour et semaine.
- **Lieux** : 20 lieux, accessibles depuis la barre du bas ou les étiquettes sur la carte. Un clic cadre la caméra sur le lieu.
- **Menu de déplacement** : pour un autre lieu que celui où se trouve le Respo, propose 4 transports (à pied, taxi commun, Yonga, moto). Chacun affiche son coût en Nkap, en énergie et en humeur, et sa durée. La circulation (fluide, chargée, embouteillages) change la durée.
  - Le Respo se déplace sur les vraies routes et la caméra le suit.
- **Personnages** : leur portrait se déplace sur la carte selon leur routine (horaires de semaine, de vendredi et de week-end). Un clic sur un personnage cadre le lieu où il se trouve.
- **Sauvegarde** automatique dans le navigateur (`localStorage`). La partie commence avec 2 000 Nkap.

## Règles à conserver

- **Deux temps distincts.** Les animations utilisent le temps réel. Le calendrier du jeu (minutes depuis lundi 08:00, semaine 1) n’avance que lorsqu’une action est confirmée : aujourd’hui, seul un trajet le fait avancer. Une animation ne doit jamais ajouter de minutes.
- **Un paiement par confirmation.** Le coût d’un trajet est débité une seule fois, au clic, avant l’animation. Les ressources sont revérifiées au moment du clic.
- **Bornes.** Énergie dans `[0, maximum]`, humeur dans `[0, 140]`, argent jamais négatif. Les points Respo sont cumulés et le niveau en est dérivé.
- **Trafic stable.** La condition de circulation est figée pour une tranche de temps de jeu : rouvrir le menu ne permet pas de tirer une nouvelle condition.
- **Coordonnées.** Dans Babylon, Y est la hauteur et X/Z le sol. Dans Blender, Z est la hauteur ; la conversion se fait à l’export GLB.

## Organisation du code (`src/`)

| Fichier | Rôle |
| --- | --- |
| `main.ts` | Scène, caméra, HUD, lieux, repères sur la carte, animation des trajets, chargement de la ville. |
| `prototype.css` | Mise en page minimale. |
| `game-clock.ts` | Calendrier persistant (heure, jour, semaine). |
| `currency.ts` | Portefeuille Nkap. |
| `player-resources.ts` | Énergie, humeur, influence, karma, points Respo. |
| `respo-level.ts` | Courbe des niveaux et bonus d’énergie par niveau. |
| `travel.ts` | Réseau routier, calcul d’itinéraire et devis des 4 transports. |
| `travel-ui.ts` | Menu de déplacement. |
| `traffic-conditions.ts` | Condition de circulation par tranche de temps. |
| `journey-playback.ts` | Déroulé visuel d’un trajet (phases et échantillonnage du chemin). |
| `npcs.ts`, `npc-navigation.ts` | Routines des personnages et position sur la carte. |
| `city-layout.ts`, `road-network.ts` | Échelle de la carte et réseau des routes. |
| `surfaces.ts`, `toon-city.ts` | Matériaux de l’eau et des sols, style cartoon des bâtiments. |
| `i18n.ts` | Textes en français par défaut, traduction anglaise dans `data/i18n-en.json`. |

## Données réglables

| Fichier | Contenu |
| --- | --- |
| `travel-rules.json` | Conversion en mètres, période du trafic, probabilités de circulation. |
| `src/travel.ts` (`travelModes`) | Prix, énergie, humeur et vitesse de chaque transport. |
| `src/data/npcs.json` | Identités et portraits des personnages. |
| `src/data/npc-routines.json` | Horaires et lieux des personnages, en minutes (`[début, fin[`). |
| `city-layout.json` | Agrandissement de la carte. |

## Génération de la ville

La ville vient du projet Unity d’origine, exportée depuis Blender par `scripts/build_wsp.py`. Le script ne sauvegarde jamais le fichier source.
`node scripts/compress-city.mjs` produit la version compressée du jeu (WebP + Meshopt). Le décodeur Meshopt est servi depuis `public/vendor/`.
Le modèle source non compressé (`models-src/mboa-wsp.glb`, 22 Mo) n’est pas dans le dépôt.

## Retiré de cette version (disponible sous `version-complete`)

- Habillage graphique, effets, sons, écran titre, guide, jour/nuit.
- Animations de la ville : voitures, bateaux, passants, avions.
- Menus des lieux et services : repas, sommeil, cantine, restaurant, sorties, sac, confort de la maison.
- Travail : dossiers, file d’usagers, missions, réunions.
- Survie : faim, fatigue, factures.
- Attente.
- Conversations et relations avec les personnages.
