// Tests de l'outil 2 : décodeur de nom d'image
// Lancement : npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyserNomImage } = require('../src/js/outils/nom-image.js');

test('un nom court est complété avec les valeurs par défaut de Docker Hub', () => {
  const resultat = analyserNomImage('nginx');
  assert.equal(resultat.valide, true);
  assert.equal(resultat.registre, 'docker.io');
  assert.equal(resultat.espaceDeNoms, 'library');
  assert.equal(resultat.depot, 'nginx');
  assert.equal(resultat.etiquette, 'latest');
  assert.equal(resultat.nomComplet, 'docker.io/library/nginx:latest');
  assert.deepEqual(resultat.implicites, ['registre', 'espaceDeNoms', 'etiquette']);
});

test('une image d\'un utilisateur Docker Hub garde son espace de noms', () => {
  const resultat = analyserNomImage('bitnami/redis:7.4');
  assert.equal(resultat.registre, 'docker.io');
  assert.equal(resultat.espaceDeNoms, 'bitnami');
  assert.equal(resultat.etiquette, '7.4');
  assert.deepEqual(resultat.implicites, ['registre']);
});

test('un registre externe est reconnu', () => {
  const resultat = analyserNomImage('ghcr.io/mon-equipe/api:1.2');
  assert.equal(resultat.registre, 'ghcr.io');
  assert.equal(resultat.espaceDeNoms, 'mon-equipe');
  assert.equal(resultat.depot, 'api');
  assert.equal(resultat.etiquette, '1.2');
  assert.deepEqual(resultat.implicites, []);
});

test('un registre local avec un port n\'est pas confondu avec une étiquette', () => {
  const resultat = analyserNomImage('localhost:5000/app');
  assert.equal(resultat.registre, 'localhost:5000');
  assert.equal(resultat.espaceDeNoms, null);
  assert.equal(resultat.depot, 'app');
  assert.equal(resultat.etiquette, 'latest');
});

test('un espace de noms sur plusieurs niveaux est conservé', () => {
  const resultat = analyserNomImage('registry.gitlab.com/groupe/projet/web:2.0');
  assert.equal(resultat.espaceDeNoms, 'groupe/projet');
  assert.equal(resultat.depot, 'web');
});

test('une empreinte remplace l\'étiquette par défaut', () => {
  const empreinte = 'sha256:' + 'a'.repeat(64);
  const resultat = analyserNomImage('nginx@' + empreinte);
  assert.equal(resultat.valide, true);
  assert.equal(resultat.etiquette, null);
  assert.equal(resultat.empreinte, empreinte);
  assert.equal(resultat.nomComplet, 'docker.io/library/nginx@' + empreinte);
});

test('les majuscules sont refusées', () => {
  const resultat = analyserNomImage('MonImage');
  assert.equal(resultat.valide, false);
  assert.match(resultat.erreurs[0], /majuscules/);
});

test('une empreinte mal formée est refusée', () => {
  const resultat = analyserNomImage('nginx@sha256:1234');
  assert.equal(resultat.valide, false);
});

test('une saisie vide est refusée', () => {
  assert.equal(analyserNomImage('').valide, false);
});

test('latest déclenche une remarque', () => {
  const resultat = analyserNomImage('nginx:latest');
  assert.equal(resultat.remarques.some((remarque) => remarque.includes('latest')), true);
});

test('deux barres obliques qui se suivent sont refusées', () => {
  const resultat = analyserNomImage('mon-equipe//api');
  assert.equal(resultat.valide, false);
  assert.equal(resultat.erreurs.length, 1);
  assert.match(resultat.erreurs[0], /partie vide/);
});
