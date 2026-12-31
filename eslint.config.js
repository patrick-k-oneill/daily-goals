// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier/flat');
const { readdirSync } = require('node:fs');
const path = require('node:path');

const FEATURE_IMPORTS = {
  backup: ['goals', 'gratitude'],
  sync: ['backup', 'goals', 'gratitude'],
  widget: ['goals'],
};

const features = readdirSync(path.join(__dirname, 'src/features'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const layerZones = [
  {
    target: ['./src/components', './src/hooks', './src/lib', './src/constants'],
    from: ['./src/features', './src/app'],
    message: 'Shared code never imports a feature or a route.',
  },
  {
    target: ['./src/lib', './src/constants'],
    from: ['./src/components', './src/hooks'],
    message: 'lib and constants sit below components and hooks.',
  },
  ...features.map((feature) => ({
    target: `./src/features/${feature}`,
    from: './src/features',
    except: [feature, ...(FEATURE_IMPORTS[feature] ?? [])].map((name) => `./${name}`),
    message: 'A feature imports another only along the paths listed in eslint.config.js.',
  })),
];

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    ignores: ['dist/*', '.expo/*', 'node_modules/*', 'coverage/*'],
  },
  {
    settings: {
      'import/resolver': { typescript: true },
    },
    rules: {
      'import/no-restricted-paths': ['error', { basePath: __dirname, zones: layerZones }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'smart'],
      'prefer-const': 'error',
      'no-var': 'error',
      'react/jsx-no-useless-fragment': 'warn',
      'react/self-closing-comp': 'warn',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: ['eslint.config.js'],
    languageOptions: { globals: { __dirname: 'readonly' } },
  },
  {
    files: ['scripts/loop/**'],
    rules: { 'no-console': 'off' },
  },
]);
