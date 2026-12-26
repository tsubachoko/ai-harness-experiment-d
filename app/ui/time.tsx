import { useHydrated } from "./use-hydrated.ts";

const two = (n: number) => String(n).padStart(2, "0");

/** 利用者のタイムゾーンで表示する。サーバーでは分からないので、最初は UTC で描画する。 */
export function Time({ value }: { value: string }) {
  const hydrated = useHydrated();
  const date = new Date(value);
  const local =
    `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ` +
    `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
  const utc = `${value.slice(0, 19).replace("T", " ")} UTC`;
  return <time dateTime={value}>{hydrated ? local : utc}</time>;
}
