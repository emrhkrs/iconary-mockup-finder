import "server-only";
import { adminDb } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";
import { mapEtsyReceipt, type EtsyApiReceipt, type MappedReceipt } from "@/lib/etsy/parse";

/**
 * Minimal Etsy Open API v3 client (official endpoints only).
 * Auth: OAuth 2.0 (PKCE) by the shop owner once via Admin → Settings → Etsy; tokens live in
 * `integration_credentials` (service-role only). Scopes: transactions_r listings_r.
 */
const API = "https://openapi.etsy.com/v3";
const TOKEN_URL = "https://api.etsy.com/v3/public/oauth/token";

type Tokens = { access_token: string; refresh_token: string; expires_at: number; shop_id?: string };

export function etsyConfigured() {
  const e = serverEnv.etsy();
  return Boolean(e.keystring && e.sharedSecret);
}

function apiKeyHeader() {
  const e = serverEnv.etsy();
  // Etsy requires "keystring:shared_secret" in x-api-key.
  return `${e.keystring}:${e.sharedSecret}`;
}

async function loadTokens(): Promise<Tokens | null> {
  const { data } = await adminDb().from("integration_credentials").select("data").eq("provider", "etsy").maybeSingle();
  return (data?.data as Tokens) ?? null;
}

export async function saveTokens(tokens: Tokens) {
  const { error } = await adminDb()
    .from("integration_credentials")
    .upsert({ provider: "etsy", data: tokens, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function exchangeToken(params: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: serverEnv.etsy().keystring ?? "", ...params }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Etsy token exchange failed (${res.status})`);
  const json = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expires_at: Date.now() + (json.expires_in - 60) * 1000,
  };
}

async function accessToken(): Promise<{ token: string; shopId: string } | null> {
  const tokens = await loadTokens();
  if (!tokens) return null;
  const shopId = tokens.shop_id || serverEnv.etsy().shopId;
  if (!shopId) return null;
  if (tokens.expires_at > Date.now()) return { token: tokens.access_token, shopId };
  const fresh = await exchangeToken({ grant_type: "refresh_token", refresh_token: tokens.refresh_token });
  await saveTokens({ ...fresh, shop_id: shopId });
  return { token: fresh.access_token, shopId };
}

export async function etsyConnected() {
  if (!etsyConfigured()) return false;
  const t = await loadTokens();
  return Boolean(t && (t.shop_id || serverEnv.etsy().shopId));
}

/** Etsy user id is the numeric prefix of the access token ("12345.abc…"). */
export function etsyUserIdFromToken(accessTokenValue: string) {
  return accessTokenValue.split(".")[0];
}

export async function etsyGet<T>(path: string): Promise<{ status: number; body: T | null }> {
  const auth = await accessToken();
  if (!auth) throw new Error("Etsy is not connected");
  const res = await fetch(`${API}${path.replace("{shop_id}", auth.shopId)}`, {
    headers: { "x-api-key": apiKeyHeader(), authorization: `Bearer ${auth.token}` },
    cache: "no-store",
  });
  if (res.status === 404) return { status: 404, body: null };
  if (!res.ok) throw new Error(`Etsy API ${path} failed (${res.status})`);
  return { status: res.status, body: (await res.json()) as T };
}

/** Fetches a receipt of OUR shop. Returns null when Etsy doesn't know it (wrong shop, mistyped, very old). */
export async function fetchShopReceipt(receiptId: string): Promise<MappedReceipt | null> {
  const r = await etsyGet<EtsyApiReceipt>(`/application/shops/{shop_id}/receipts/${encodeURIComponent(receiptId)}`);
  return r.body ? mapEtsyReceipt(r.body) : null;
}
