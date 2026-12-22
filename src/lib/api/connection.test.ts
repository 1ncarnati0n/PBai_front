import { describe, expect, it } from 'vitest';
import { defaultBaseUrl, normalizeBaseUrl, normalizeToken } from './connection';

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

describe('defaultBaseUrl', () => {
  it('stays on 127.0.0.1 for a page opened on this machine', () => {
    for (const hostname of ['localhost', '127.0.0.1', '[::1]'])
      expect(defaultBaseUrl({ protocol: 'http:', hostname })).toBe('http://127.0.0.1:8780');
  });
  it('points another device at the host that served the page', () => {
    expect(defaultBaseUrl({ protocol: 'http:', hostname: 'box.example.ts.net' })).toBe('http://box.example.ts.net:8780');
  });
});

describe('normalizeToken', () => {
  it('trims what a paste adds', () => {
    expect(normalizeToken(' abc123\n')).toBe('abc123');
  });
  it('rejects what a header cannot carry', () => {
    for (const bad of ['', '토큰', 'abc def', 'abc\u200b']) expect(() => normalizeToken(bad)).toThrow();
  });
});
