import { Outlet } from "react-router";
import { ErrorView } from "../ui/error-view.tsx";
import type { Route } from "./+types/error-frame";

export default function ErrorFrame() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <ErrorView error={error} />;
}
