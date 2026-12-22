import { createCookie } from "react-router";
import { SESSION_LIFETIME_SECONDS } from "../services/auth.ts";

const base = { path: "/", httpOnly: true, sameSite: "lax" } as const;

const sessionCookie = createCookie("cms_session", { ...base, maxAge: SESSION_LIFETIME_SECONDS });
/** 画面遷移の直後に 1 度だけ表示する成功メッセージ */
const flashCookie = createCookie("cms_flash", { ...base, maxAge: 60 });

async function readText(cookie: typeof sessionCookie, request: Request): Promise<string | null> {
  const value: unknown = await cookie.parse(request.headers.get("Cookie"));
  return typeof value === "string" && value !== "" ? value : null;
}

export const readSessionToken = (request: Request) => readText(sessionCookie, request);
export const readFlash = (request: Request) => readText(flashCookie, request);

export const sessionHeader = (token: string) => sessionCookie.serialize(token);
export const clearSessionHeader = () => sessionCookie.serialize("", { maxAge: 0 });
export const flashHeader = (message: string) => flashCookie.serialize(message);
export const clearFlashHeader = () => flashCookie.serialize("", { maxAge: 0 });
