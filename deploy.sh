#!/usr/bin/env bash
# Déploiement simulé de l'application ESNL-CAD
# Usage : bash deploy.sh <archive>
# Le script vérifie l'archive et affiche les étapes d'un déploiement, sans rien installer.

set -euo pipefail

ARCHIVE="${1:-}"

if [ -z "$ARCHIVE" ]; then
  echo "Erreur : indiquer l'archive à déployer (exemple : bash deploy.sh esnl-cad.tar.gz)." >&2
  exit 1
fi

if [ ! -f "$ARCHIVE" ]; then
  echo "Erreur : l'archive $ARCHIVE est introuvable." >&2
  exit 1
fi

CONTENU="$(tar -tzf "$ARCHIVE")"

if ! grep -qx './index.html' <<< "$CONTENU"; then
  echo "Erreur : l'archive ne contient pas index.html." >&2
  exit 1
fi

echo "Simulation du déploiement de $ARCHIVE"
echo "1. Archive vérifiée : $(grep -c -v '/$' <<< "$CONTENU") fichiers, dont index.html"
echo "2. Copie de l'archive vers le serveur (simulée)"
echo "3. Décompression dans le dossier publié par le serveur web (simulée)"
echo "4. Vérification que la page d'accueil répond (simulée)"
echo "Déploiement simulé terminé."
