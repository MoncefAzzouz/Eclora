/** Short-lived browser memory for public labels/settings, never product stock,
 * prices, accounts or checkout validation. Failures can always be retried. */
const REVISION_KEY = 'eclora-public-content-revision';
function revision() {
  try { return typeof window === 'undefined' ? '' : localStorage.getItem(REVISION_KEY) ?? ''; }
  catch { return ''; }
}

/** Also reaches a storefront tab opened in the same browser as the admin. */
export function invalidatePublicResources() {
  try { localStorage.setItem(REVISION_KEY, `${Date.now()}-${Math.random()}`); }
  catch { /* Storage can be disabled; the short expiry still applies. */ }
}

export function publicResource<T>(fetcher: () => Promise<T>, maxAgeMs = 60_000) {
  let value: T | undefined, savedAt = 0, pending: Promise<T> | undefined, version = 0;
  let knownRevision = revision();
  const checkRevision = () => {
    const next = revision();
    if (next !== knownRevision) { value = undefined; savedAt = 0; pending = undefined; version++; knownRevision = next; }
  };
  return {
    peek: () => { checkRevision(); return value; },
    seed(next: T) { knownRevision = revision(); value = next; savedAt = Date.now(); version++; },
    clear() { value = undefined; savedAt = 0; pending = undefined; version++; },
    load(): Promise<T> {
      checkRevision();
      if (value !== undefined && Date.now() - savedAt < maxAgeMs) return Promise.resolve(value);
      if (pending) return pending;
      const current = version;
      const request = fetcher().then((next) => {
        if (version === current) { value = next; savedAt = Date.now(); }
        return next;
      }).finally(() => { if (pending === request) pending = undefined; });
      pending = request;
      return request;
    },
  };
}
