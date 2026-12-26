/** ログイン後の移動先。外部の URL や解釈の曖昧なパスは受け付けない。 */
export function safeNextPath(value: string | null): string {
  const isLocal = value !== null && /^\/(?![/\\])[^\\\s]*$/.test(value);
  return isLocal ? value : "/entries";
}
