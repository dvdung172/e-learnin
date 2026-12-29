import { describe, expect, it } from 'vitest';
import { hasYamlComment } from './yaml-comments.ts';

describe('YAML comment policy', () => {
  it.each(['# note', 'key: value # note', '---\n- a\n- b # note', 'key: | # header\n  value'])(
    'rejects comments in %s',
    (source) => {
      expect(hasYamlComment(source)).toBe(true);
    },
  );
  it.each([
    'key: "a # b"',
    'url: https://example.org/path#fragment',
    'key: |\n  # data',
    'key: value',
  ])('preserves scalar content in %s', (source) => {
    expect(hasYamlComment(source)).toBe(false);
  });
});
