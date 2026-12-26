/** If-None-Match の値が、現在の ETag と一致するか（F-API-2）。取得なので `W/` の有無は区別しない（RFC 9110 13.1.2）。 */
export function matchesEtag(ifNoneMatch: string | null, etag: string): boolean {
  if (ifNoneMatch?.trim() === "*") return true;
  const tags: string[] = ifNoneMatch?.match(/"[^"]*"/g) ?? [];
  return tags.includes(etag);
}
