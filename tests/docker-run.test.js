// Tests de l'outil 1 : générateur de commande docker run
// Lancement : npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { genererCommande } = require('../src/js/outils/docker-run.js');

test('une image seule donne la commande minimale', () => {
  const resultat = genererCommande({ image: 'nginx:1.30' });
  assert.deepEqual(resultat.erreurs, []);
  assert.equal(resultat.commande, 'docker run nginx:1.30');
});

test('toutes les options sont placées dans le bon ordre', () => {
  const resultat = genererCommande({
    image: 'mysql:8.4',
    nom: 'base',
    detache: true,
    ports: [{ hote: '3307', conteneur: '3306' }],
    volumes: [{ source: 'donnees-mysql', cible: '/var/lib/mysql' }],
    variables: [{ cle: 'MYSQL_ROOT_PASSWORD', valeur: 'secret' }],
    redemarrage: 'unless-stopped',
    reseau: 'back'
  });
  assert.deepEqual(resultat.erreurs, []);
  assert.equal(
    resultat.commande,
    'docker run -d --name base -p 3307:3306 -v donnees-mysql:/var/lib/mysql -e MYSQL_ROOT_PASSWORD=secret --restart unless-stopped --network back mysql:8.4'
  );
});

test('chaque élément de la commande a une explication', () => {
  const resultat = genererCommande({ image: 'nginx:1.30', detache: true, ports: [{ hote: '8080', conteneur: '80' }] });
  assert.equal(resultat.explications.length, 3);
  assert.match(resultat.explications[1].explication, /localhost:8080/);
});

test('les lignes entièrement vides sont ignorées', () => {
  const resultat = genererCommande({ image: 'nginx:1.30', ports: [{ hote: '', conteneur: '' }], variables: [{ cle: '', valeur: '' }] });
  assert.equal(resultat.commande, 'docker run nginx:1.30');
});

test('une valeur avec des espaces est protégée par des guillemets', () => {
  const resultat = genererCommande({ image: 'alpine:3.22', variables: [{ cle: 'MESSAGE', valeur: 'Bonjour à tous' }] });
  assert.equal(resultat.commande, "docker run -e 'MESSAGE=Bonjour à tous' alpine:3.22");
});

test('un dossier de la machine est expliqué comme un partage de dossier', () => {
  const resultat = genererCommande({ image: 'nginx:1.30', volumes: [{ source: './site', cible: '/usr/share/nginx/html' }] });
  assert.match(resultat.explications[0].explication, /dossier \.\/site de la machine/);
});

test('l\'image est obligatoire', () => {
  const resultat = genererCommande({ image: '  ' });
  assert.equal(resultat.erreurs.length, 1);
  assert.equal(resultat.commande, '');
});

test('un port hors limites est refusé', () => {
  const resultat = genererCommande({ image: 'nginx:1.30', ports: [{ hote: '70000', conteneur: '80' }] });
  assert.equal(resultat.erreurs.length, 1);
  assert.match(resultat.erreurs[0], /65535/);
});

test('la cible d\'un volume doit être un chemin absolu', () => {
  const resultat = genererCommande({ image: 'nginx:1.30', volumes: [{ source: 'donnees', cible: 'data' }] });
  assert.equal(resultat.erreurs.length, 1);
});

test('un nom de conteneur invalide est refusé', () => {
  const resultat = genererCommande({ image: 'nginx:1.30', nom: '-web' });
  assert.equal(resultat.erreurs.length, 1);
});

test('--rm et --restart ensemble sont refusés', () => {
  const resultat = genererCommande({ image: 'nginx:1.30', supprimerALArret: true, redemarrage: 'always' });
  assert.equal(resultat.erreurs.length, 1);
  assert.match(resultat.erreurs[0], /incompatibles/);
});

test('un nom de variable qui commence par un chiffre est refusé', () => {
  const resultat = genererCommande({ image: 'nginx:1.30', variables: [{ cle: '1VAR', valeur: 'x' }] });
  assert.equal(resultat.erreurs.length, 1);
  assert.match(resultat.erreurs[0], /Variable n°1/);
  assert.equal(resultat.commande, '');
});
