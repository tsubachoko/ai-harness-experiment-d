import type { Config } from "@react-router/dev/config";

export default {
  ssr: true,
  // 画面数が少ないので、ルートの情報は最初にまとめて渡す（画面を移るたびの追加の要求をなくす）
  routeDiscovery: { mode: "initial" },
} satisfies Config;
