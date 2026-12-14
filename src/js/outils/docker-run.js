/*
 * Outil 1 : générateur de commande "docker run"
 *
 * Ce fichier ne contient que la logique (aucun affichage).
 * Il est utilisé par la page docker-run.html et par les tests automatisés.
 *
 * Fonction principale : genererCommande(options)
 *   options = {
 *     image: "nginx:1.30",                         obligatoire
 *     nom: "web",                                  facultatif
 *     detache: true,                               lance le conteneur en arrière-plan (-d)
 *     supprimerALArret: false,                     supprime le conteneur quand il s'arrête (--rm)
 *     ports: [{ hote: "8080", conteneur: "80" }],
 *     volumes: [{ source: "donnees", cible: "/data" }],
 *     variables: [{ cle: "TZ", valeur: "Europe/Paris" }],
 *     redemarrage: "no" | "always" | "unless-stopped" | "on-failure",
 *     reseau: "mon-reseau"                         facultatif
 *   }
 *
 *   Résultat = { erreurs: [...], commande: "docker run ...", explications: [...] }
 *   Si erreurs n'est pas vide, commande vaut "".
 */
(function (racine) {
  'use strict';

  const POLITIQUES_REDEMARRAGE = {
    'no': 'le conteneur ne redémarre jamais automatiquement (valeur par défaut)',
    'always': 'le conteneur redémarre toujours, y compris au redémarrage de Docker',
    'unless-stopped': 'le conteneur redémarre toujours, sauf si on l\'a arrêté volontairement',
    'on-failure': 'le conteneur redémarre uniquement s\'il s\'arrête sur une erreur'
  };

  // Nom autorisé par Docker pour un conteneur, un réseau ou un volume nommé
  const MOTIF_NOM = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
  // Nom autorisé pour une variable d'environnement
  const MOTIF_VARIABLE = /^[A-Za-z_][A-Za-z0-9_]*$/;

  // Une ligne est "vide" quand toutes ses valeurs sont vides : on l'ignore
  function ligneVide(ligne) {
    return Object.values(ligne).every(function (valeur) {
      return String(valeur === undefined || valeur === null ? '' : valeur).trim() === '';
    });
  }

  function texte(valeur) {
    return String(valeur === undefined || valeur === null ? '' : valeur).trim();
  }

  function estUnPortValide(valeur) {
    if (!/^[0-9]+$/.test(valeur)) return false;
    const nombre = Number(valeur);
    return nombre >= 1 && nombre <= 65535;
  }

  // Une source de volume qui ressemble à un chemin désigne un dossier de la machine (bind mount).
  // Sinon, c'est un volume nommé géré par Docker.
  function estUnDossierDeLaMachine(source) {
    return /^(\/|\.\/|\.\.\/|~|[A-Za-z]:[\\/]|\$\{?PWD)/.test(source) || source === '.';
  }

  // Ajoute des guillemets simples quand une valeur contient des caractères spéciaux (espaces, etc.)
  function proteger(valeur) {
    if (/^[A-Za-z0-9_./:=@%+,-]+$/.test(valeur)) return valeur;
    return '\'' + valeur.replace(/'/g, '\'\\\'\'') + '\'';
  }

  function verifierOptions(options) {
    const erreurs = [];
    const image = texte(options.image);

    if (image === '') {
      erreurs.push('L\'image est obligatoire (par exemple nginx:1.30).');
    } else if (/\s/.test(image)) {
      erreurs.push('Le nom de l\'image ne doit pas contenir d\'espace.');
    }

    const nom = texte(options.nom);
    if (nom !== '' && !MOTIF_NOM.test(nom)) {
      erreurs.push('Le nom du conteneur ne peut contenir que des lettres, des chiffres, et les caractères _ . - (sans commencer par l\'un d\'eux).');
    }

    (options.ports || []).forEach(function (port, index) {
      if (ligneVide(port)) return;
      const hote = texte(port.hote);
      const conteneur = texte(port.conteneur);
      if (!estUnPortValide(hote) || !estUnPortValide(conteneur)) {
        erreurs.push('Port n°' + (index + 1) + ' : les deux ports doivent être des nombres entre 1 et 65535.');
      }
    });

    (options.volumes || []).forEach(function (volume, index) {
      if (ligneVide(volume)) return;
      const source = texte(volume.source);
      const cible = texte(volume.cible);
      if (source === '' || cible === '') {
        erreurs.push('Volume n°' + (index + 1) + ' : la source et la cible sont obligatoires.');
        return;
      }
      if (!cible.startsWith('/')) {
        erreurs.push('Volume n°' + (index + 1) + ' : la cible est un chemin dans le conteneur et doit commencer par / (par exemple /data).');
      }
      if (!estUnDossierDeLaMachine(source) && (!MOTIF_NOM.test(source) || source.length < 2)) {
        erreurs.push('Volume n°' + (index + 1) + ' : un nom de volume doit faire au moins 2 caractères (lettres, chiffres, _ . -). Pour un dossier de la machine, commencer par ./ ou /.');
      }
    });

    (options.variables || []).forEach(function (variable, index) {
      if (ligneVide(variable)) return;
      const cle = texte(variable.cle);
      if (!MOTIF_VARIABLE.test(cle)) {
        erreurs.push('Variable n°' + (index + 1) + ' : le nom doit commencer par une lettre ou _ et ne contenir que des lettres, des chiffres et _.');
      }
    });

    const redemarrage = texte(options.redemarrage) || 'no';
    if (!Object.prototype.hasOwnProperty.call(POLITIQUES_REDEMARRAGE, redemarrage)) {
      erreurs.push('Politique de redémarrage inconnue : ' + redemarrage + '.');
    } else if (options.supprimerALArret && redemarrage !== 'no') {
      erreurs.push('Les options --rm et --restart sont incompatibles : un conteneur supprimé à l\'arrêt ne peut pas redémarrer.');
    }

    const reseau = texte(options.reseau);
    if (reseau !== '' && !MOTIF_NOM.test(reseau)) {
      erreurs.push('Le nom du réseau ne peut contenir que des lettres, des chiffres, et les caractères _ . -.');
    }

    return erreurs;
  }

  function genererCommande(options) {
    options = options || {};
    const erreurs = verifierOptions(options);
    if (erreurs.length > 0) {
      return { erreurs: erreurs, commande: '', explications: [] };
    }

    const morceaux = ['docker', 'run'];
    const explications = [];

    function ajouter(fragment, explication) {
      morceaux.push(fragment);
      explications.push({ fragment: fragment, explication: explication });
    }

    if (options.detache) {
      ajouter('-d', 'lance le conteneur en arrière-plan : le terminal reste disponible.');
    }
    if (options.supprimerALArret) {
      ajouter('--rm', 'supprime automatiquement le conteneur dès qu\'il s\'arrête.');
    }

    const nom = texte(options.nom);
    if (nom !== '') {
      ajouter('--name ' + nom, 'donne le nom "' + nom + '" au conteneur, pour le retrouver facilement (docker stop ' + nom + ').');
    }

    (options.ports || []).forEach(function (port) {
      if (ligneVide(port)) return;
      const hote = texte(port.hote);
      const conteneur = texte(port.conteneur);
      ajouter('-p ' + hote + ':' + conteneur,
        'le port ' + hote + ' de la machine redirige vers le port ' + conteneur + ' du conteneur (adresse : http://localhost:' + hote + ').');
    });

    (options.volumes || []).forEach(function (volume) {
      if (ligneVide(volume)) return;
      const source = texte(volume.source);
      const cible = texte(volume.cible);
      const explication = estUnDossierDeLaMachine(source)
        ? 'le dossier ' + source + ' de la machine est partagé avec le conteneur, à l\'emplacement ' + cible + '.'
        : 'le volume nommé "' + source + '", géré par Docker, conserve les données de ' + cible + ' même si le conteneur est supprimé.';
      ajouter('-v ' + proteger(source + ':' + cible), explication);
    });

    (options.variables || []).forEach(function (variable) {
      if (ligneVide(variable)) return;
      const cle = texte(variable.cle);
      const valeur = texte(variable.valeur);
      ajouter('-e ' + proteger(cle + '=' + valeur), 'définit la variable d\'environnement ' + cle + ', lue par le programme au démarrage.');
    });

    const redemarrage = texte(options.redemarrage) || 'no';
    if (redemarrage !== 'no') {
      ajouter('--restart ' + redemarrage, POLITIQUES_REDEMARRAGE[redemarrage] + '.');
    }

    const reseau = texte(options.reseau);
    if (reseau !== '') {
      ajouter('--network ' + reseau, 'branche le conteneur sur le réseau "' + reseau + '" (à créer avant avec docker network create ' + reseau + ').');
    }

    const image = texte(options.image);
    ajouter(image, 'l\'image à partir de laquelle le conteneur est créé. Elle est téléchargée si elle n\'est pas déjà présente.');

    return { erreurs: [], commande: morceaux.join(' '), explications: explications };
  }

  const api = {
    genererCommande: genererCommande,
    verifierOptions: verifierOptions,
    POLITIQUES_REDEMARRAGE: POLITIQUES_REDEMARRAGE
  };

  // Rend les fonctions disponibles pour les tests (Node.js) ou pour la page web (navigateur)
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    racine.DockerRun = api;
  }
})(this);
