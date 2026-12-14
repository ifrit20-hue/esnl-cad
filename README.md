# ESNL-CAD — Container Administration & Deployment

Boîte à outils web statique (HTML, CSS, JavaScript sans framework) dédiée à l'administration et au déploiement de conteneurs Docker :

1. **Générateur de commande `docker run`** : assemble une commande `docker run` valide à partir d'un formulaire, explique chaque option et bloque les combinaisons incompatibles.
2. **Décodeur de nom d'image** : découpe un nom d'image Docker (registre, espace de noms, dépôt, étiquette ou empreinte) et affiche les valeurs implicites ajoutées par Docker.
3. **Vérificateur de `Dockerfile`** : contrôle un `Dockerfile` ligne par ligne selon six règles de bonnes pratiques et de sécurité (`DF001` à `DF006`).

L'application fonctionne intégralement dans le navigateur et n'exécute aucune commande sur le système hôte.

## Structure du projet

```text
.
├── .github/workflows/ci-cd.yml  pipeline CI/CD exécuté par GitHub Actions
├── src/                         site statique (HTML, CSS, logique et pages JS)
├── tests/                       35 tests unitaires exécutés avec node:test
├── .dockerignore                fichiers exclus du contexte de construction Docker
├── .env.example                 modèle documenté des variables de lancement Compose
├── .gitignore                   fichiers exclus du suivi Git (.env, node_modules, *.tar.gz)
├── compose.yaml                 lancement du conteneur avec Docker Compose
├── deploy.sh                    script de déploiement réel et de contrôle de santé
├── Dockerfile                   construction multistage (tests Node.js puis Nginx non-root)
├── eslint.config.js             configuration de l'analyse statique ESLint
├── package.json                 métadonnées et scripts npm (test, lint)
├── package-lock.json            versions exactes verrouillées des dépendances npm
└── README.md                    documentation du projet et du pipeline
```

## Lancer l'application

### Avec Docker Compose

Créer une première fois le fichier local `.env` à partir du modèle versionné, puis construire et démarrer le conteneur :

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
```

Lorsque la colonne `STATUS` affiche `(healthy)`, l'application est disponible sur `http://localhost:8080` (ou sur le port défini dans `.env`). Pour arrêter et supprimer le conteneur :

```bash
docker compose down
```

Variables lues par `compose.yaml` dans le fichier `.env` (non versionné) :

| Variable | Valeur par défaut | Rôle |
|---|---|---|
| `ESNL_CAD_PORT` | `8080` | Port de la machine hôte sur lequel l'application est publiée |
| `ESNL_CAD_IMAGE` | `esnl-cad` | Nom de l'image Docker utilisée ou construite |
| `ESNL_CAD_TAG` | `local` | Étiquette (version) de l'image Docker |

## Lancer les tests et le lint

Avec Node.js (version 22.13 minimum, Node.js 24 recommandée) :

```bash
npm ci
npm run lint
npm test
```

- `npm run lint` vérifie la qualité du code JavaScript avec ESLint.
- `npm test` exécute les **35 tests unitaires** répartis sur les trois outils (`tests/docker-run.test.js`, `tests/nom-image.test.js`, `tests/dockerfile.test.js`).
- Ces 35 tests sont également exécutés automatiquement à chaque construction de l'image Docker.

## Image de production

### Architecture multistage et sécurité

Le `Dockerfile` repose sur deux étapes reliées par `COPY --from=tests` :

1. **Étape `tests` (`node:24-alpine`)** : installe les dépendances exactes via `npm ci` et exécute `npm test`. Cette étape ne part jamais en production, ce qui évite d'embarquer Node.js, `node_modules` ou les tests dans l'image finale et réduit fortement sa taille comme sa surface d'attaque.
2. **Étape finale (`nginxinc/nginx-unprivileged:1.30-alpine`)** : récupère uniquement le dossier `/app/src/` depuis l'étape `tests`, sert le site sur le port `8080` et vérifie toutes les 30 secondes que la page d'accueil répond grâce à `HEALTHCHECK`.

Deux mécanismes complètent la protection de l'image :

- **Rôle de `USER 101`** : tous les processus Nginx s'exécutent sous l'utilisateur sans privilèges `nginx` (`uid=101`) et non en `root` (`uid=0`). Les fichiers du site dans `/usr/share/nginx/html` appartenant à `root` en lecture seule, un attaquant qui prendrait la main sur le processus web ne peut ni modifier les pages servies (`Permission denied`), ni disposer des droits administrateur en cas de faille d'isolement.
- **Rôle de `.dockerignore`** : il exclut `.git`, `node_modules`, `*.md` et `.env` du contexte envoyé au démon Docker lors de `COPY . .`. Cela allège le contexte de construction, empêche le dossier `node_modules` local d'écraser celui installé par `npm ci`, et garantit qu'aucun fichier sensible (`.env`, historique `.git`) n'entre dans une couche de l'image.

### Construction manuelle

```bash
docker build -t esnl-cad:1.0.0 .
```

Cette commande exécute d'abord les 35 tests dans l'étape `tests` : si l'un d'eux échoue, la construction s'arrête immédiatement et aucune image n'est produite.

## Pipeline CI/CD

Le pipeline est décrit dans `.github/workflows/ci-cd.yml` et s'exécute avec GitHub Actions.

### Déclenchement

| Événement | Jobs exécutés |
|---|---|
| Push sur `main` | Intégration, Image (avec publication), Déploiement |
| Pull request vers `main` | Intégration, Image (sans publication) |

### Jobs

| Job | Étapes | Condition |
|---|---|---|
| Intégration | installation des dépendances (`npm ci`), lint (`npm run lint`), tests (`npm test`) | toujours |
| Image | construction de l'image multistage, analyse des vulnérabilités avec Trivy (rapport non bloquant sur les niveaux `CRITICAL` et `HIGH`), publication sur GitHub Container Registry | après la réussite d'Intégration ; publication sur push uniquement |
| Déploiement | exécution de `deploy.sh` : téléchargement de l'image, lancement du conteneur, attente de l'état `healthy`, vérification de la page d'accueil | après la réussite d'Image, sur push uniquement |

Chaque job ne démarre que si le précédent a réussi : une erreur de lint, un test en échec ou une image qui ne se construit pas empêchent la publication et le déploiement.

### Image publiée

L'image est publiée sous le nom `ghcr.io/ifrit20-hue/esnl-cad`, avec l'étiquette `sha-` suivie des 7 premiers caractères du commit qui l'a produite. Les versions publiées sont visibles dans la rubrique « Packages » du dépôt.

### Secrets nécessaires

| Secret | Contenu | Utilisé par |
|---|---|---|
| `GHCR_TOKEN` | jeton personnel GitHub (classic) avec la seule portée `read:packages` | `deploy.sh`, pour télécharger l'image |

Le job Image publie avec le jeton automatique `GITHUB_TOKEN`, qui ne demande aucune configuration.

### Déployer à la main

Depuis le dossier du projet, avec Docker et le jeton :

```bash
export GHCR_USER=ifrit20-hue
read -rs GHCR_TOKEN
export GHCR_TOKEN
bash deploy.sh ghcr.io/ifrit20-hue/esnl-cad sha-effd457
```

Le script s'arrête avec un code d'erreur si le conteneur n'atteint pas l'état `healthy` ou si la page d'accueil ne répond pas.
