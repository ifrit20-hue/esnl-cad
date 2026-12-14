#!/usr/bin/env bash
# Déploiement de l'application ESNL-CAD dans un conteneur
# Usage : bash deploy.sh <image> <étiquette>
# Exemple : bash deploy.sh ghcr.io/compte/esnl-cad sha-ba7d2d1
# Variables d'environnement facultatives :
#   GHCR_USER et GHCR_TOKEN : identifiants du registre, pour une image privée
#   ESNL_CAD_PORT : port publié sur la machine (8080 par défaut, lu aussi dans .env)
# Le script s'exécute depuis le dossier du projet, qui contient compose.yaml.

set -euo pipefail

IMAGE="${1:-}"
ETIQUETTE="${2:-}"

if [ -z "$IMAGE" ] || [ -z "$ETIQUETTE" ]; then
  echo "Erreur : indiquer l'image et son étiquette (exemple : bash deploy.sh ghcr.io/compte/esnl-cad sha-ba7d2d1)." >&2
  exit 1
fi

# Compose lit ces deux variables dans compose.yaml ; elles l'emportent sur le fichier .env
export ESNL_CAD_IMAGE="$IMAGE"
export ESNL_CAD_TAG="$ETIQUETTE"
PORT="${ESNL_CAD_PORT:-8080}"

echo "1. Connexion au registre"
if [ -n "${GHCR_TOKEN:-}" ]; then
  # --password-stdin : le jeton passe par l'entrée standard, il n'apparaît pas dans la liste des processus
  printf '%s' "$GHCR_TOKEN" | docker login ghcr.io --username "${GHCR_USER:?GHCR_USER doit être défini avec GHCR_TOKEN}" --password-stdin
else
  echo "   Pas de jeton GHCR_TOKEN : on suppose l'image publique ou une connexion déjà ouverte."
fi

echo "2. Téléchargement de l'image $IMAGE:$ETIQUETTE"
docker pull "$IMAGE:$ETIQUETTE"

echo "3. Remplacement du conteneur"
# --no-build : on déploie l'image téléchargée, on ne la reconstruit pas
docker compose up -d --no-build

echo "4. Attente du contrôle de santé (30 vérifications, espacées de 2 secondes)"
ETAT="starting"
for _ in $(seq 1 30); do
  ETAT="$(docker inspect --format '{{.State.Health.Status}}' esnl-cad)"
  if [ "$ETAT" != "starting" ]; then
    break
  fi
  sleep 2
done
if [ "$ETAT" != "healthy" ]; then
  echo "Erreur : le conteneur est dans l'état $ETAT au lieu de healthy." >&2
  echo "Derniers contrôles de santé (code de sortie de la commande de contrôle) :" >&2
  docker inspect --format '{{range .State.Health.Log}}{{.Start}} : code {{.ExitCode}}{{println}}{{end}}' esnl-cad >&2
  echo "Derniers journaux du conteneur :" >&2
  docker compose logs --tail 10 >&2
  exit 1
fi
echo "   État du conteneur : $ETAT"

echo "5. Vérification de la page d'accueil sur le port $PORT"
if ! curl --fail --silent --show-error --output /dev/null "http://localhost:$PORT/"; then
  echo "Erreur : la page d'accueil ne répond pas." >&2
  exit 1
fi

docker compose ps
echo "Déploiement terminé : $IMAGE:$ETIQUETTE répond sur http://localhost:$PORT/"
