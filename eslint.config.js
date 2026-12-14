// Configuration ESLint du projet ESNL-CAD
// Documentation : https://eslint.org/docs/latest/use/configure/
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  // Règles recommandées par ESLint, appliquées à tous les fichiers .js
  js.configs.recommended,

  // Code de l'application : scripts chargés par le navigateur
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        module: 'readonly'
      }
    }
  },

  // Tests et fichier de configuration : exécutés par Node.js
  {
    files: ['tests/**/*.js', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node
      }
    }
  }
];
