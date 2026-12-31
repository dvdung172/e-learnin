const checkComments = 'node packages/quality/src/check-comments.ts';

const checkFormat = 'oxfmt --check --no-error-on-unmatched-pattern';

export default {
  '*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}': [checkComments, 'oxlint', checkFormat],
  '*.{json,md}': checkFormat,
  '*.{yaml,yml}': [checkComments, checkFormat],
};
