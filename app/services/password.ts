import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify<string, Buffer, number, Buffer>(scrypt);
const KEY_LENGTH = 32;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, KEY_LENGTH);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

/** 照合先がないときも同じ計算をして、応答時間からユーザーの有無が分からないようにする。 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const [salt = "", expected = ""] = (stored ?? `${"0".repeat(32)}:${"0".repeat(64)}`).split(":");
  const key = await derive(password, Buffer.from(salt, "hex"), KEY_LENGTH);
  return timingSafeEqual(key, Buffer.from(expected, "hex")) && stored !== null;
}
