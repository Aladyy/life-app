#!/bin/sh
# Crée les fichiers à téléverser chez l'hébergeur :
#   dist/life-planethoster.zip : l'app (à renvoyer à chaque mise à jour). Ne contient ni config.php ni vendor/.
#   dist/life-sdk.zip          : la bibliothèque Anthropic (api/vendor/), à envoyer une seule fois
#                                (puis seulement si elle change). Nécessaire pour l'analyse photo.
set -e
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/life-planethoster.zip dist/life-sdk.zip
zip -qr dist/life-planethoster.zip \
  index.html .htaccess manifest.webmanifest sw.js .nojekyll css js assets api \
  -x "api/config.php" -x "api/vendor/*" -x "*.DS_Store"
echo "OK -> dist/life-planethoster.zip ($(du -h dist/life-planethoster.zip | cut -f1))"
if [ -d api/vendor ]; then
  zip -qr dist/life-sdk.zip api/vendor -x "*.DS_Store"
  echo "OK -> dist/life-sdk.zip ($(du -h dist/life-sdk.zip | cut -f1))"
fi
