import { describe, expect, it } from 'vitest';
import { defaultBaseUrl, normalizeBaseUrl, normalizeToken, refusal, sameOriginApi } from './connection';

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

describe('refusal', () => {
  it('keeps the real account to main and stage', () => {
    for (const branch of ['main', 'stage']) expect(refusal('live', branch)).toBe('');
    for (const branch of ['fix-chart', 'stage-2', '']) expect(refusal('live', branch)).toMatch(/실계좌/); // '': no branch, or no git
    expect(refusal('mock', 'fix-chart')).toBe('');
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

describe('sameOriginApi', () => {
  const answer = (status: number, type: string) => async () => new Response('', { status, headers: { 'content-type': type } });
  it('recognises the backend behind the page', async () => {
    expect(await sameOriginApi('http://x:4400', answer(401, 'application/problem+json'))).toBe('http://x:4400');
  });
  it('is not fooled by a static host or a failure', async () => {
    expect(await sameOriginApi('http://x', answer(200, 'text/html'))).toBeNull();
    expect(await sameOriginApi('http://x', answer(404, 'text/plain'))).toBeNull();
    expect(await sameOriginApi('http://x', () => Promise.reject(new TypeError('offline')))).toBeNull();
  });
});
