/** If-None-Match uses weak comparison for GET/HEAD, never substring matching. */
export function matchesMediaEtag(header: string | null, etag?: string) {
  if (!header || !etag) return false;
  const normalize = (value: string) => value.trim().replace(/^W\//, "").replace(/^"(.*)"$/, "$1");
  return header.split(",").some(value => value.trim() === "*" || normalize(value) === normalize(etag));
}
