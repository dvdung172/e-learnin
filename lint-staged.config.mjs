const checkComments = 'node packages/quality/src/check-comments.ts';

export default {
  '*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}': [checkComments, 'oxlint', 'oxfmt --check'],
  '*.{json,md}': 'oxfmt --check',
  '*.{yaml,yml}': [checkComments, 'oxfmt --check'],
};
