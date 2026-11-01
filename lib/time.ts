/**
 * Current time for async Server Components. They render once per request, so the value is stable
 * for that render; keeping it here (outside component bodies) satisfies React's purity lint.
 */
export function requestNow() {
  return Date.now();
}
export function isoFromNow(ms = 0) {
  return new Date(requestNow() + ms).toISOString();
}
