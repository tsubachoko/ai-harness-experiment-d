/**
 * JSON テキストの検査と整形。
 *
 * JSON.parse → JSON.stringify では大きな数値の精度、重複キー、整数風キーの順序が変わるため、
 * トークンはそのまま保ち、トークン間の空白だけを作り直す。
 * 再帰しないので、深いネストでもスタックを使い切らない。
 */
const WHITESPACE = " \t\n\r";
const PUNCTUATION = "{}[],:";
const INDENT = "  ";

/** 正しければ null、誤りなら位置を含む説明を返す。 */
export function findJsonSyntaxError(text: string): string | null {
  try {
    JSON.parse(text);
    return null;
  } catch (error) {
    const position = /position (\d+)/.exec(error instanceof Error ? error.message : "")?.[1];
    if (position === undefined) return "JSON の構文が正しくありません";
    const lines = text.slice(0, Number(position)).split("\n");
    return `JSON の構文が正しくありません（${lines.length} 行 ${(lines.at(-1) ?? "").length + 1} 列付近）`;
  }
}

function endOfString(text: string, start: number): number {
  let i = start + 1;
  while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
  return i + 1;
}

function endOfLiteral(text: string, start: number): number {
  let i = start;
  while (i < text.length && !WHITESPACE.includes(text.charAt(i)) && !PUNCTUATION.includes(text.charAt(i)))
    i++;
  return i;
}

/** 構文が正しい JSON テキストを、空白を除いたトークンに分ける。 */
function* tokenize(text: string): Generator<string> {
  let i = 0;
  while (i < text.length) {
    const char = text.charAt(i);
    if (WHITESPACE.includes(char)) {
      i++;
      continue;
    }
    let end = i + 1;
    if (char === '"') end = endOfString(text, i);
    else if (!PUNCTUATION.includes(char)) end = endOfLiteral(text, i);
    yield text.slice(i, end);
    i = end;
  }
}

type Output = { write: (token: string) => void; newline: (depth: number) => void };

function writePretty(text: string, output: Output): void {
  let depth = 0;
  let justOpened = false;
  for (const token of tokenize(text)) {
    const closes = token === "}" || token === "]";
    if (closes) depth--;
    // 空のオブジェクトと配列は {} [] のまま、それ以外は括弧の内側で改行する
    if (justOpened !== closes) output.newline(depth);
    justOpened = token === "{" || token === "[";
    if (justOpened) depth++;
    output.write(token === ":" ? ": " : token);
    if (token === ",") output.newline(depth);
  }
}

/** JSON.stringify(value, null, 2) と同じ体裁に整形する。 */
export function prettyJson(text: string): string {
  const parts: string[] = [];
  writePretty(text, {
    write: (token) => parts.push(token),
    newline: (depth) => parts.push(`\n${INDENT.repeat(depth)}`),
  });
  return parts.join("");
}

/** 整形結果を作らずに、その文字数だけを求める。 */
export function prettyJsonLength(text: string): number {
  let length = 0;
  writePretty(text, {
    write: (token) => {
      length += token.length;
    },
    newline: (depth) => {
      length += 1 + INDENT.length * depth;
    },
  });
  return length;
}

/** 空白を取り除く。 */
export function minifiedJson(text: string): string {
  return [...tokenize(text)].join("");
}
