import { Parser } from 'yaml';

function isComment(token: unknown): boolean {
  if (!token || typeof token !== 'object') return false;
  if ('type' in token && token.type === 'comment') return true;
  return Object.values(token).some(isComment);
}

export function hasYamlComment(source: string): boolean {
  for (const token of new Parser().parse(source)) {
    if (isComment(token)) return true;
  }
  return false;
}
