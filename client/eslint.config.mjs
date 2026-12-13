import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    ignores: ['.next/**', 'node_modules/**', 'src/lib/api-types.generated.ts'],
  },
  {
    rules: {
      'no-console': 'error',
    },
  },
];

export default eslintConfig;
