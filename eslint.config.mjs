import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Règles ESLint racines Tchoply — typage strict et respect des frontières
 * modulaires du monolithe (ADR-0002 / ADR-0003).
 */
export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      'apps/web/next-env.d.ts',
      'packages/api-contracts/src/generated/**',
      'apps/api/prisma/generated/**',
      'docs/**',
      'infra/**'
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.node,
        ...globals.browser
      }
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' }
      ],
      'no-console': ['warn', { allow: ['warn', 'error'] }]
    }
  },
  // Frontière stricte Front-end : apps/web ne peut jamais importer apps/api, apps/worker ni Prisma.
  {
    files: ['apps/web/**/*.ts', 'apps/web/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@tchoply/api', '@tchoply/api/*', '@tchoply/worker', '@tchoply/worker/*', '@prisma/*'],
              message:
                'ADR-0002/0003 : apps/web doit communiquer exclusivement via @tchoply/api-contracts et @tchoply/ui.'
            }
          ]
        }
      ]
    }
  },
  // Frontière stricte Packages partagés : pas de dépendance vers les apps.
  {
    files: ['packages/**/*.ts', 'packages/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@tchoply/api', '@tchoply/api/*', '@tchoply/worker', '@tchoply/worker/*', '@tchoply/web', '@tchoply/web/*'],
              message: 'ADR-0002 : un package partagé ne doit pas dépendre d’une application.'
            }
          ]
        }
      ]
    }
  },
  // NestJS utilise emitDecoratorMetadata : les classes injectées par constructeur doivent rester des imports runtime.
  {
    files: ['apps/api/**/*.ts', 'apps/worker/**/*.ts'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'off'
    }
  },
  // Frontière stricte API : aucun import direct vers la couche interne d’un autre module métier.
  {
    files: ['apps/api/src/modules/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../*/internal/*', '../../*/internal/*'],
              message:
                'ADR-0002 : utiliser uniquement l’interface publique d’un module métier (jamais son dossier internal/).'
            }
          ]
        }
      ]
    }
  }
);
