# Image de l'application "ESNL-CAD" (Container Administration & Deployment)
# Construction en deux étapes : les tests, puis le serveur web.

# Étape 1 : exécuter les tests avec Node.js
FROM node:24-alpine AS tests
WORKDIR /app
# Dépendances d'abord : Docker réutilise cette couche tant que ces deux fichiers ne changent pas
COPY package.json package-lock.json ./
RUN npm ci
# Puis le reste du projet (filtré par .dockerignore) et les tests
COPY . .
RUN npm test

# Étape 2 : l'image finale, qui ne reçoit que le site
FROM nginxinc/nginx-unprivileged:1.30-alpine
# Copie depuis l'étape tests : l'étape 1 doit donc réussir pour que l'image existe
COPY --from=tests /app/src/ /usr/share/nginx/html/
# Utilisateur sans privilèges prévu par l'image de base (identifiant 101)
USER 101
EXPOSE 8080
# Docker vérifie toutes les 30 secondes que la page d'accueil répond
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:8080/ || exit 1
