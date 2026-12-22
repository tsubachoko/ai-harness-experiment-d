import type { ReactNode } from "react";
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  useRouteLoaderData,
} from "react-router";
import type { Route } from "./+types/root";
import { readMonitoringConfig } from "./monitoring/config.ts";
import { ErrorView } from "./ui/error-view.tsx";
import "./ui/styles.css";

export const meta: Route.MetaFunction = () => [{ title: "JSON 管理 CMS" }];

export function loader({ request }: Route.LoaderArgs) {
  return { monitoring: readMonitoringConfig(request) };
}

export const shouldRevalidate = () => false;

export function Layout({ children }: { children: ReactNode }) {
  const monitoring = useRouteLoaderData<typeof loader>("root")?.monitoring;
  // data-path は、スクリプトが動き始める前に URL が変わったことの検出に使う（app/entry.client.tsx）
  const { pathname } = useLocation();
  return (
    <html lang="ja" data-path={pathname}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        {monitoring && <meta name="monitoring" content={JSON.stringify(monitoring)} />}
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function Root() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return (
    <main>
      <ErrorView error={error} />
    </main>
  );
}
