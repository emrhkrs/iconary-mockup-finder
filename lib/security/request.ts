import "server-only";
import { headers } from "next/headers";
import { hmac } from "@/lib/security/tokens";
import { serverEnv } from "@/lib/env";

export async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "unknown").trim();
}

/** Keyed hash of the client IP: lets us rate-limit and audit without storing raw IPs. */
export async function ipHash() {
  return hmac(serverEnv.appSecret(), `ip:${await clientIp()}`).slice(0, 32);
}
