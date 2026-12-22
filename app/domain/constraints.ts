/** 仕様書の制約値。クライアントとサーバーの両方がここだけを参照する。 */
export const ENTRY_CONSTRAINTS = {
  nameMax: 100,
  slugMax: 64,
  slugPattern: /^[a-z0-9]+(-[a-z0-9]+)*$/,
  descriptionMax: 500,
  bodyMaxBytes: 1024 * 1024,
  /** 整形後の大きさの上限（文字数）。深いネストで応答が際限なく膨らむのを防ぐ */
  prettyBodyMaxLength: 64 * 1024 * 1024,
} as const;

export const USER_CONSTRAINTS = {
  usernamePattern: /^[a-z0-9_]{3,32}$/,
  passwordMin: 8,
  passwordMax: 72,
} as const;

/** 見た目の文字数（サロゲートペアを 1 文字と数える） */
export function countCharacters(text: string): number {
  let count = 0;
  for (const _ of text) count++;
  return count;
}
