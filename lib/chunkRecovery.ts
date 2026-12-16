const MISSING_CHUNK = /dynamically imported module|Importing a module script failed|Loading chunk [^ ]+ failed/i;
const LAST_TRY = 'chunk-recovery-at';

/**
 * A code file that could not be downloaded, usually asked for while a new version was being deployed.
 * The host marks everything under /_next/static/ as cacheable for a year, "not found" included, so a
 * plain reload can keep failing. Re-download the files past the browser cache, then reload.
 * Returns false when this is some other error, or when it just tried and `force` is not set.
 */
export async function recoverFromMissingChunk(error: unknown, { force = false } = {}): Promise<boolean> {
  const message = error instanceof Error ? error.message : String(error);
  if (!MISSING_CHUNK.test(message)) return false;
  // One automatic try a minute, so a file that is really gone cannot cause a reload loop.
  if (!force && Date.now() - Number(sessionStorage.getItem(LAST_TRY) ?? 0) < 60_000) return false;
  sessionStorage.setItem(LAST_TRY, String(Date.now()));

  const failed = message.match(/https?:\/\/\S+\.js/)?.[0];
  const loaded = performance.getEntriesByType('resource').map((entry) => entry.name);
  const urls = new Set([...(failed ? [failed] : []), ...loaded.filter((url) => /\/_next\/static\/.+\.js$/.test(url))]);
  await Promise.all([...urls].map((url) => fetch(url, { cache: 'reload' }).catch(() => {})));

  window.location.reload();
  return true;
}
