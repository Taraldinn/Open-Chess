import { beforeEach, describe, expect, it, vi } from 'vitest';
import { recoverFromMissingChunk } from '@/lib/chunkRecovery';

const BASE = 'https://swiss.example/_next/static/chunks';
const missing = new TypeError(`Failed to fetch dynamically imported module: ${BASE}/abc_1.js`);

let store: Map<string, string>;
const fetchMock = vi.fn(async () => new Response(''));
const reload = vi.fn();

beforeEach(() => {
  store = new Map();
  fetchMock.mockClear();
  reload.mockClear();
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('window', { location: { reload } });
  vi.stubGlobal('performance', { getEntriesByType: () => [{ name: `${BASE}/dep.js` }, { name: 'https://swiss.example/a.png' }] });
});

describe('recoverFromMissingChunk', () => {
  it('replaces the cached copies of the code files, then reloads', async () => {
    expect(await recoverFromMissingChunk(missing)).toBe(true);
    expect(fetchMock.mock.calls).toEqual([
      [`${BASE}/abc_1.js`, { cache: 'reload' }],
      [`${BASE}/dep.js`, { cache: 'reload' }],
    ]);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload again straight away, unless the user asks', async () => {
    await recoverFromMissingChunk(missing);
    expect(await recoverFromMissingChunk(missing)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(await recoverFromMissingChunk(missing, { force: true })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('leaves other errors alone', async () => {
    expect(await recoverFromMissingChunk(new Error('boom'))).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
