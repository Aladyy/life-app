# Life : nutrition et sport

Petite app web installable (PWA) qui reprend l'essentiel d'**OpenNutriTracker** (journal alimentaire, objectif calorique, macros) et d'**openGym** (routines, séance guidée, minuteur de repos, records). Fonctionne sur mobile et sur PC, hors connexion, sans compte. Les données restent sur l'appareil.

## Lancer en local

```bash
python3 -m http.server 5173
```

Puis ouvrir http://localhost:5173.

## Fonctions

- **Journal** : objectif calculé avec Mifflin-St Jeor × niveau d'activité, anneau des calories, barres des macros, 4 repas, eau, copie d'un repas depuis la veille.
- **Ajouter un aliment** : recherche Open Food Facts (avec le nom d'une enseigne : « skyr lidl »), table Ciqual de l'Anses (≈ 3 300 aliments génériques), 83 aliments de base et tes aliments perso. Scan de code-barres (caméra), ajout rapide en kcal ou en macros, création d'aliments.
- **Sport** : 248 exercices (240 animés, free-exercise-db), 9 programmes types (Full body, PPL, Haut/Bas, 5×5, split, maison, haltères, machines, fessiers), routines modifiables, séance guidée avec poids pré-remplis depuis la dernière fois, minuteur de repos (son + vibration), détection des records, historique.
- **Apple Santé** (avec un compte) : un Raccourci iPhone envoie les pas et la dépense active du jour à `api/index.php?a=health` (clé « X-Health-Key » créée dans Profil). Ces jours-là, l'objectif = métabolisme × 1,2 + kcal actives. Les séances de cardio envoyées par Health Auto Export (REST API, JSON) arrivent dans l'historique Sport.
- **Progrès** : courbe du poids, calories sur 14 jours par rapport à l'objectif, séances par semaine, records et 1RM estimé par exercice.
- **Profil** : objectifs, répartition des macros, thème, export/import JSON.

## Installer sur le téléphone

L'app doit être servie en **HTTPS** pour s'installer, marcher hors ligne et utiliser la caméra. Le plus simple est GitHub Pages, Netlify ou Cloudflare Pages (gratuits) : on pousse le dossier tel quel, sans étape de build. Ensuite :
- iPhone : Safari → Partager → « Sur l'écran d'accueil »
- Android / PC (Chrome, Edge) : icône « Installer » dans la barre d'adresse

## Compte et synchronisation (hébergement PHP)

Hébergée chez un hébergeur PHP + MySQL (PlanetHoster par exemple), l'app propose un compte et la synchronisation entre appareils (`api/index.php`). Le guide pas à pas est dans **[TUTO-PLANETHOSTER.md](TUTO-PLANETHOSTER.md)**. Le zip à téléverser se crée avec `./scripts/build-zip.sh`.

## Mise en ligne automatique

Chaque envoi sur la branche `main` de GitHub met le site à jour sur life.alady.fr, en environ une minute
(`.github/workflows/deploy.yml`, envoi en FTPS). Les identifiants FTP sont des secrets du dépôt GitHub.
`api/config.php` et `api/vendor/` restent uniquement sur le serveur et ne sont jamais modifiés par le déploiement.
Le zip (`./scripts/build-zip.sh`) reste disponible pour une mise en ligne manuelle.

## Structure

```
index.html, manifest.webmanifest, sw.js
css/style.css
js/app.js            routeur + délégation d'événements
js/store.js          état, localStorage, calculs nutrition
js/data.js           exercices, programmes, aliments de base
js/off.js            Open Food Facts + scanner
js/ciqual.js         table Ciqual (assets/ciqual.json, chargée à la demande)
js/views/*.js        journal, gym, progress, profile
```

Données des aliments : © contributeurs Open Food Facts (ODbL) ; Anses, Table de composition nutritionnelle des aliments Ciqual 2025 (Licence Ouverte Etalab).
