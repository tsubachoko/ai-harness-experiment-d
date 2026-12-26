import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** サーバーでの描画と、スクリプトが動き始める前は false */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
