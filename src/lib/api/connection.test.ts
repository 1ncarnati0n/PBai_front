import { describe, expect, it } from 'vitest';
import { normalizeBaseUrl } from './connection';

describe('normalizeBaseUrl', () => {
  it('keeps origin and path without trailing slashes', () => {
    expect(normalizeBaseUrl(' http://127.0.0.1:8780/ ')).toBe('http://127.0.0.1:8780');
    expect(normalizeBaseUrl('https://pbai.example/api//')).toBe('https://pbai.example/api');
  });
  it('rejects non-http schemes and garbage', () => {
    expect(() => normalizeBaseUrl('ftp://x')).toThrow();
    expect(() => normalizeBaseUrl('127.0.0.1:8780')).toThrow();
    expect(() => normalizeBaseUrl('')).toThrow();
  });
});
