/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  transform: { '^.+\.(t|j)s$': '@swc/jest' },
  testMatch: ['**/?(*.)test.ts'],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/index.ts', '!src/**/types.ts'],
  coverageThreshold: { global: { lines: 90, branches: 85, functions: 90, statements: 90 } },
};
