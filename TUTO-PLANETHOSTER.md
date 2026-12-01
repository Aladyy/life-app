# Installer Life chez PlanetHoster (panneau N0C)

**Résultat :** l'app est sur `https://life.tondomaine.fr`, avec ton compte. Tes données sont sauvegardées dans ta base MySQL et synchronisées entre ton téléphone et ton PC.

⏱ Compter environ 20 minutes. Remplace partout `tondomaine.fr` par ton vrai domaine, et `life` par le sous-domaine de ton choix.

> Les noms de menus ci-dessous viennent de la documentation officielle N0C ([kb.n0c.com](https://kb.n0c.com/)). Le panneau s'ouvre sur https://mg.n0c.com. Si ton offre utilise **cPanel** au lieu de N0C, les étapes sont les mêmes, mais les menus portent d'autres noms.

---

## Ce qu'il te faut

- [ ] Ton accès au panneau N0C
- [ ] Un nom de domaine (géré chez PlanetHoster ou ailleurs)
- [ ] Le fichier **`dist/life-planethoster.zip`** (dans le dossier du projet). Pour le refaire après une mise à jour : `./scripts/build-zip.sh`

---

## Étape 1 : Créer le sous-domaine

1. N0C → **Domaines** → **Gestion des domaines**
2. Clique sur **Ajouter**, puis sur **Sous-domaine**
3. Remplis les champs :
   - **Nom de sous-domaine** : `life`
   - **Domaine** : choisis `tondomaine.fr`
   - **Racine du document** : `life.tondomaine.fr`. C'est le dossier qui contiendra l'app. **Note bien ce nom**, tu y reviendras à l'étape 5.
4. Clique sur **Créer**

**Ton domaine est-il géré ailleurs (OVH, Gandi…) ?** Ajoute chez ce registrar un enregistrement **A** avec le nom `life` et pour valeur l'adresse IP de ton hébergement, affichée dans N0C. Si le domaine est chez PlanetHoster, il n'y a rien à faire.

## Étape 2 : Activer le HTTPS (obligatoire)

Le HTTPS est indispensable pour la caméra (le scan), l'installation sur téléphone et la sécurité de ton mot de passe.

1. **Domaines** → **Gestion des domaines** → bouton **SSL/TLS** sur la ligne de `life.tondomaine.fr`
2. Le certificat Let's Encrypt est installé et renouvelé automatiquement. Attends la **coche** dans la colonne SSL : ça peut prendre quelques minutes, parfois plus si le sous-domaine vient d'être créé.
3. Pour forcer le HTTPS : **Domaines** → **Redirections** → **Créer** → onglet **Interne** → choisis `life.tondomaine.fr` et coche la redirection vers `https://`

## Étape 3 : Régler PHP

1. **Langages** → **PHP**
2. Dans **Versions PHP**, choisis **8.2 ou plus récent**, puis clique sur **Appliquer**
3. Dans l'onglet **Extensions PHP**, vérifie que **`pdo_mysql`** est cochée. Si tu changes quelque chose, clique sur **Sauvegarder**.

## Étape 4 : Créer la base de données

1. **Bases de données** → **Bases de données SQL** → **Créer**
2. Remplis le formulaire :
   - **Nom de la base de données** : `life`
   - Coche **Créer un utilisateur**
   - **Nom d'utilisateur** : `life`
   - **Mot de passe** : un mot de passe long et aléatoire, **à noter**. Tu n'auras jamais à le taper dans l'app.
   - Coche **tous les privilèges**
3. Clique sur **Créer**
4. **Recopie les noms exacts affichés** dans la liste. N0C ajoute souvent un préfixe, par exemple `abcd1234_life` au lieu de `life`, et ce sont ces noms complets qu'il faudra utiliser.

Il n'y a rien d'autre à faire dans la base : l'app crée ses tables toute seule au premier lancement.

## Étape 5 : Téléverser l'app

1. **Fichiers** → **Gestionnaire de fichiers** → interface **Local**
2. Ouvre le dossier du sous-domaine (celui de l'étape 1)
3. Clique sur **Importer**, puis choisis `life-planethoster.zip`
4. Sélectionne le zip, puis **Extraire une archive**
5. Vérifie que **`index.html` est directement dans le dossier** (et pas dans un sous-dossier). Tu dois voir :
   ```
   life.tondomaine.fr/
   ├── index.html
   ├── sw.js
   ├── manifest.webmanifest
   ├── api/
   ├── assets/
   ├── css/
   └── js/
   ```
6. Tu peux supprimer le `.zip`

## Étape 6 : Brancher la base de données

1. Dans le gestionnaire de fichiers, ouvre le dossier **`api/`**
2. **Copie** `config.sample.php` sous le nom **`config.php`**. Tu peux aussi le renommer.
3. Ouvre `config.php` avec **Éditer le fichier** et remplis-le avec les noms de l'étape 4 :
   ```php
   return [
       'db_host' => 'localhost',
       'db_name' => 'abcd1234_life',      // nom EXACT de la base
       'db_user' => 'abcd1234_life',      // nom EXACT de l'utilisateur
       'db_pass' => 'ton-mot-de-passe-de-base',
       'allow_register' => true,          // on fermera à l'étape 9
   ];
   ```
4. Enregistre

`config.php` n'est jamais accessible depuis le web : il est protégé par `api/.htaccess`.

## Étape 7 : Vérifier que tout marche

Ouvre **https://life.tondomaine.fr/api/index.php?a=ping**. Tu dois voir :

```json
{"ok":true,"app":"life","register":true}
```

| Tu vois… | Cause | Solution |
|---|---|---|
| `{"error":"config_missing"}` | `config.php` est absent | Refais l'étape 6 et vérifie que le fichier est bien dans `api/` |
| `{"error":"server_error"}` | La connexion à la base échoue | Vérifie le nom de la base, l'utilisateur et le mot de passe (préfixe compris). Si c'est bon, consulte l'article phpMyAdmin de N0C pour trouver le bon `db_host`. |
| Du code PHP s'affiche | PHP n'est pas actif sur ce dossier | Refais l'étape 3 |
| Page 404 | Le zip a été extrait dans un sous-dossier | Déplace les fichiers pour que `index.html` soit à la racine |
| Erreur de certificat | Le SSL n'est pas encore prêt | Attends quelques minutes (étape 2) |

## Étape 8 : Créer ton compte

1. Ouvre **https://life.tondomaine.fr** → **Profil** → **Compte & synchro**
2. Choisis **Créer un compte**, saisis ton email et un mot de passe (8 caractères minimum)
3. Sur ton téléphone et tes autres appareils, ouvre la même adresse → **Profil** → **Connexion**

Tout ce que tu notes se synchronise ensuite automatiquement, en quelques secondes. Hors connexion, ça part au retour du réseau.

**Tu as déjà des données sur l'ancienne adresse (`aladyy.github.io/life-app`) ?**
1. Sur l'ancienne adresse : **Profil** → **Exporter**
2. Sur la nouvelle, une fois connecté : **Profil** → **Importer**. Les données partent aussitôt sur ton serveur.

## Étape 9 : Fermer les inscriptions (important)

Une fois ton compte créé, empêche les inconnus d'en créer un sur ton serveur :

1. Ouvre `api/config.php` avec **Éditer le fichier**
2. Passe `'allow_register' => true` à **`false`**
3. Enregistre

Le ping de l'étape 7 doit maintenant afficher `"register":false`, et le bouton « Créer un compte » disparaît de l'app.

## Étape 10 : Installer l'app sur ton téléphone

- **iPhone** : ouvre l'adresse dans **Safari**, puis **Partager** → **Sur l'écran d'accueil**
- **Android** : ouvre-la dans Chrome, puis menu ⋮ → **Installer l'application**
- **PC** : clique sur l'icône d'installation dans la barre d'adresse de Chrome ou Edge

---

## Mettre à jour l'app plus tard

1. Sur ton Mac : `./scripts/build-zip.sh` (ou demande-le-moi)
2. Dans N0C : téléverse le nouveau zip dans le même dossier, puis **Extraire une archive** en acceptant d'écraser les fichiers
3. Ton `config.php` **n'est pas touché** (il n'est jamais dans le zip), et tes données non plus
4. Sur le téléphone, ferme complètement l'app et rouvre-la pour charger la nouvelle version

## Sauvegardes et sécurité

- **Historique automatique** : le serveur garde les **30 versions précédentes** de tes données (table `life_history`). En cas de problème, on peut revenir en arrière.
- **Sauvegardes de l'hébergeur** : PlanetHoster sauvegarde aussi ton hébergement et ta base.
- **Export manuel** : **Profil** → **Exporter** te donne une copie complète dans un fichier.
- **Mots de passe** : ils sont chiffrés (`password_hash`). Après 10 essais ratés, la connexion est bloquée 15 minutes. Chaque appareil reste connecté jusqu'à 180 jours sans activité.
- **Supprimer le compte** : depuis **Profil** → **Compte & synchro**. Ça efface tes données du serveur, mais pas de l'appareil.

## Et la version GitHub Pages ?

`aladyy.github.io/life-app` continue de marcher, mais **sans compte ni synchro** (GitHub ne fait pas tourner de PHP). Une fois ton domaine en place, tu peux la garder comme secours, ou la désactiver dans les réglages du dépôt GitHub (**Settings** → **Pages**).
