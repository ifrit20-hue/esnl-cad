/*
 * Outil 3 : vérificateur de Dockerfile
 *
 * Ce fichier ne contient que la logique (aucun affichage).
 * Il est utilisé par la page dockerfile.html et par les tests automatisés.
 *
 * Fonction principale : analyserDockerfile(texte)
 *   Résultat = { instructions: [...], problemes: [...], resume: { erreur, avertissement, conseil } }
 *   Chaque problème = { ligne, regle, niveau, message }
 *     niveau : "erreur" (le fichier ne fonctionnera pas),
 *              "avertissement" (mauvaise pratique à corriger),
 *              "conseil" (amélioration recommandée)
 *
 * Règles vérifiées :
 *   DF001  le fichier doit commencer par FROM
 *   DF002  l'image de base doit avoir une version précise (pas de latest)
 *   DF003  le conteneur ne doit pas tourner en root
 *   DF004  le cache des paquets doit être nettoyé (apt-get, apk)
 *   DF005  préférer COPY à ADD pour copier des fichiers locaux
 *   DF006  prévoir un HEALTHCHECK
 */
(function (racine) {
  'use strict';

  const REGLES = {
    DF001: 'Le Dockerfile doit commencer par FROM',
    DF002: 'Image de base sans version précise',
    DF003: 'Conteneur exécuté en root',
    DF004: 'Cache des paquets non nettoyé',
    DF005: 'ADD utilisé à la place de COPY',
    DF006: 'Aucun HEALTHCHECK'
  };

  // Découpe le texte en instructions, en recollant les lignes terminées par "\"
  function lireInstructions(texte) {
    const lignes = String(texte === undefined || texte === null ? '' : texte).split(/\r?\n/);
    const instructions = [];
    let enCours = null;

    lignes.forEach(function (contenu, index) {
      const ligne = contenu.trim();
      // Les commentaires et lignes vides sont ignorés, même au milieu d'une instruction sur plusieurs lignes
      if (ligne === '' || ligne.startsWith('#')) return;

      const continueSurLaLigneSuivante = ligne.endsWith('\\');
      const morceau = continueSurLaLigneSuivante ? ligne.slice(0, -1).trim() : ligne;

      if (enCours === null) {
        enCours = { ligne: index + 1, texte: morceau };
      } else {
        enCours.texte += ' ' + morceau;
      }

      if (!continueSurLaLigneSuivante) {
        instructions.push(decomposer(enCours));
        enCours = null;
      }
    });

    if (enCours !== null) {
      instructions.push(decomposer(enCours));
    }
    return instructions;
  }

  function decomposer(brut) {
    const position = brut.texte.search(/\s/);
    const motCle = (position === -1 ? brut.texte : brut.texte.slice(0, position)).toUpperCase();
    const argumentsTexte = position === -1 ? '' : brut.texte.slice(position + 1).trim();
    return { ligne: brut.ligne, motCle: motCle, arguments: argumentsTexte };
  }

  // Sépare les mots en ignorant les options qui commencent par -- (comme --platform=linux/amd64)
  function motsSansOptions(argumentsTexte) {
    return argumentsTexte.split(/\s+/).filter(function (mot) {
      return mot !== '' && !mot.startsWith('--');
    });
  }

  function verifierDebut(instructions, problemes) {
    if (instructions.length === 0) {
      problemes.push({ ligne: 1, regle: 'DF001', niveau: 'erreur', message: 'Le fichier est vide : un Dockerfile commence toujours par FROM suivi de l\'image de base.' });
      return false;
    }
    // Seules des instructions ARG sont autorisées avant le premier FROM
    const premiere = instructions.find(function (instruction) { return instruction.motCle !== 'ARG'; });
    if (!premiere || premiere.motCle !== 'FROM') {
      problemes.push({
        ligne: premiere ? premiere.ligne : 1,
        regle: 'DF001',
        niveau: 'erreur',
        message: 'La première instruction doit être FROM (seul ARG est autorisé avant). Ici : ' + (premiere ? premiere.motCle : 'aucune') + '.'
      });
      return false;
    }
    return true;
  }

  function verifierVersionImage(instructions, problemes) {
    const nomsEtapes = [];
    instructions.forEach(function (instruction) {
      if (instruction.motCle !== 'FROM') return;
      const mots = motsSansOptions(instruction.arguments);
      const image = mots[0] || '';
      const positionAs = mots.findIndex(function (mot) { return mot.toUpperCase() === 'AS'; });
      const alias = positionAs !== -1 ? (mots[positionAs + 1] || '').toLowerCase() : null;

      const ignorer = image === '' ||
        image === 'scratch' ||                      // image vide spéciale, sans version
        image.includes('$') ||                      // version fournie par une variable (ARG)
        image.includes('@') ||                      // empreinte : version figée
        nomsEtapes.includes(image.toLowerCase());   // réutilise une étape précédente du même fichier

      if (!ignorer) {
        const derniereBarre = image.lastIndexOf('/');
        const deuxPoints = image.lastIndexOf(':');
        const etiquette = deuxPoints > derniereBarre ? image.slice(deuxPoints + 1) : null;
        if (etiquette === null) {
          problemes.push({ ligne: instruction.ligne, regle: 'DF002', niveau: 'avertissement', message: 'L\'image "' + image + '" n\'a pas d\'étiquette : Docker utilisera latest, dont le contenu change dans le temps. Indiquer une version, par exemple ' + image + ':1.2.' });
        } else if (etiquette === 'latest') {
          problemes.push({ ligne: instruction.ligne, regle: 'DF002', niveau: 'avertissement', message: 'L\'étiquette latest ne garantit pas une version précise : deux constructions peuvent donner des images différentes. Indiquer une version.' });
        }
      }
      if (alias) nomsEtapes.push(alias);
    });
  }

  function verifierUtilisateur(instructions, problemes) {
    // Seule la dernière étape (après le dernier FROM) produit l'image finale
    let indexDernierFrom = -1;
    instructions.forEach(function (instruction, index) {
      if (instruction.motCle === 'FROM') indexDernierFrom = index;
    });
    if (indexDernierFrom === -1) return;

    const derniereEtape = instructions.slice(indexDernierFrom);
    const instructionsUser = derniereEtape.filter(function (instruction) { return instruction.motCle === 'USER'; });

    if (instructionsUser.length === 0) {
      problemes.push({ ligne: instructions[indexDernierFrom].ligne, regle: 'DF003', niveau: 'avertissement', message: 'Aucune instruction USER : le conteneur s\'exécutera probablement en root (administrateur). Ajouter USER suivi d\'un utilisateur sans privilèges.' });
      return;
    }
    const derniere = instructionsUser[instructionsUser.length - 1];
    const utilisateur = derniere.arguments.split(':')[0].trim();
    if (utilisateur === 'root' || utilisateur === '0') {
      problemes.push({ ligne: derniere.ligne, regle: 'DF003', niveau: 'avertissement', message: 'La dernière instruction USER désigne root : en cas de faille, l\'attaquant obtiendrait les droits d\'administrateur dans le conteneur.' });
    }
  }

  function verifierCachePaquets(instructions, problemes) {
    instructions.forEach(function (instruction) {
      if (instruction.motCle !== 'RUN') return;
      const commande = instruction.arguments;
      if (/\bapt-get\s+(?:[^&|;]*\s)?install\b/.test(commande) && !/rm\s+-rf\s+\/var\/lib\/apt\/lists/.test(commande)) {
        problemes.push({ ligne: instruction.ligne, regle: 'DF004', niveau: 'avertissement', message: 'apt-get install laisse la liste des paquets dans l\'image. Ajouter && rm -rf /var/lib/apt/lists/* dans la même instruction RUN pour alléger l\'image.' });
      }
      if (/\bapk\s+(?:[^&|;]*\s)?add\b/.test(commande) && !/--no-cache\b/.test(commande)) {
        problemes.push({ ligne: instruction.ligne, regle: 'DF004', niveau: 'avertissement', message: 'apk add conserve un cache dans l\'image. Utiliser apk add --no-cache pour alléger l\'image.' });
      }
    });
  }

  function verifierAdd(instructions, problemes) {
    instructions.forEach(function (instruction) {
      if (instruction.motCle !== 'ADD') return;
      let elements;
      if (instruction.arguments.startsWith('[')) {
        // Forme JSON : ADD ["source", "destination"]
        try {
          elements = JSON.parse(instruction.arguments);
        } catch {
          elements = [];
        }
      } else {
        elements = motsSansOptions(instruction.arguments);
      }
      const sources = elements.slice(0, -1);
      const sourcesLocalesSimples = sources.filter(function (source) {
        const estUneUrl = /^https?:\/\//i.test(source) || /^git@/.test(source);
        const estUneArchive = /\.(tar|tar\.gz|tgz|tar\.bz2|tbz2|tar\.xz|txz)$/i.test(source);
        return !estUneUrl && !estUneArchive;
      });
      if (sourcesLocalesSimples.length > 0) {
        problemes.push({ ligne: instruction.ligne, regle: 'DF005', niveau: 'conseil', message: 'Pour copier des fichiers locaux, COPY est plus prévisible que ADD (ADD décompresse les archives et télécharge les URL). Remplacer ADD par COPY.' });
      }
    });
  }

  function verifierHealthcheck(instructions, problemes) {
    const present = instructions.some(function (instruction) { return instruction.motCle === 'HEALTHCHECK'; });
    if (!present) {
      problemes.push({ ligne: instructions[instructions.length - 1].ligne, regle: 'DF006', niveau: 'conseil', message: 'Aucun HEALTHCHECK : Docker sait que le conteneur tourne, mais pas s\'il répond correctement. Ajouter par exemple HEALTHCHECK CMD wget -q --spider http://127.0.0.1/ || exit 1.' });
    }
  }

  function analyserDockerfile(texte) {
    const instructions = lireInstructions(texte);
    const problemes = [];

    if (verifierDebut(instructions, problemes)) {
      verifierVersionImage(instructions, problemes);
      verifierUtilisateur(instructions, problemes);
      verifierCachePaquets(instructions, problemes);
      verifierAdd(instructions, problemes);
      verifierHealthcheck(instructions, problemes);
    }

    problemes.sort(function (a, b) { return a.ligne - b.ligne; });

    const resume = { erreur: 0, avertissement: 0, conseil: 0 };
    problemes.forEach(function (probleme) { resume[probleme.niveau] += 1; });

    return { instructions: instructions, problemes: problemes, resume: resume };
  }

  const api = { analyserDockerfile: analyserDockerfile, lireInstructions: lireInstructions, REGLES: REGLES };

  // Rend les fonctions disponibles pour les tests (Node.js) ou pour la page web (navigateur)
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    racine.VerificateurDockerfile = api;
  }
})(this);
