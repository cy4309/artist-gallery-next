/**
 * 統一資料後端客戶端：依 DATA_BACKEND 打 Cloudflare Worker 或 GAS。
 *
 * DATA_BACKEND=cloudflare | gas
 * 未設定時：有 CF_DATA_API_URL → cloudflare，否則 → gas
 */

import { postToGas } from "@/services/server/gasClient";

export type DataBackend = "cloudflare" | "gas";

export function getDataBackend(): DataBackend {
  const explicit = process.env.DATA_BACKEND?.trim().toLowerCase();
  if (explicit === "cloudflare" || explicit === "gas") return explicit;
  return process.env.CF_DATA_API_URL?.trim() ? "cloudflare" : "gas";
}

/** 僅用於錯誤訊息／診斷，不回傳 secret */
export function getCloudflareDataApiHost(): string | null {
  const raw = process.env.CF_DATA_API_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).host;
  } catch {
    return "(invalid CF_DATA_API_URL)";
  }
}

export function isCloudflareDataApiLocalhost(): boolean {
  const host = getCloudflareDataApiHost();
  if (!host) return false;
  return (
    host === "localhost" ||
    host.startsWith("127.") ||
    host === "[::1]" ||
    host.startsWith("0.0.0.0")
  );
}

function formatFetchCause(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as Error & { cause?: unknown }).cause;
  if (cause instanceof Error) {
    return `${err.message} (${cause.name}: ${cause.message})`;
  }
  if (cause != null) {
    return `${err.message} (${String(cause)})`;
  }
  return err.message;
}

export function formatCloudflareFetchError(err: unknown): string {
  const host = getCloudflareDataApiHost() || "(CF_DATA_API_URL unset)";
  const detail = formatFetchCause(err);
  const localHint = isCloudflareDataApiLocalhost()
    ? " — CF_DATA_API_URL points at localhost; Vercel/production cannot reach it. Use the deployed Worker URL (e.g. https://cyc-data-api.<account>.workers.dev)."
    : "";
  return `CF data API fetch failed (${host}): ${detail}${localHint}`;
}

async function postToCloudflare<T>(
  body: Record<string, unknown>,
): Promise<T> {
  const url = process.env.CF_DATA_API_URL?.trim();
  if (!url) throw new Error("CF_DATA_API_URL not set");

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`CF_DATA_API_URL is not a valid URL: ${url.slice(0, 80)}`);
  }

  if (
    process.env.NODE_ENV === "production" &&
    (parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "[::1]" ||
      parsed.hostname === "0.0.0.0")
  ) {
    throw new Error(
      `CF_DATA_API_URL points at ${parsed.host} in production; use the deployed Worker HTTPS URL instead`,
    );
  }

  const secret = process.env.CF_DATA_API_SECRET?.trim();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (secret) {
    headers["X-Data-Api-Secret"] = secret;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new Error(formatCloudflareFetchError(err));
  }

  const text = await res.text();
  let json: T;
  try {
    json = JSON.parse(text) as T;
  } catch {
    throw new Error(
      `CF data API non-JSON (HTTP ${res.status}, host ${parsed.host}): ${text.slice(0, 200)}`,
    );
  }

  if (!res.ok) {
    const err =
      json && typeof json === "object" && "error" in json
        ? String((json as { error?: string }).error)
        : `HTTP ${res.status}`;
    const hint =
      err === "Unauthorized"
        ? " — check CF_DATA_API_SECRET matches Worker DATA_API_SECRET"
        : "";
    throw new Error(`CF data API failed (${parsed.host}): ${err}${hint}`);
  }

  return json;
}

/** 強制打 Cloudflare（遷移用，忽略 DATA_BACKEND） */
export async function postToCloudflareOnly<T = Record<string, unknown>>(
  body: Record<string, unknown>,
): Promise<T> {
  return postToCloudflare<T>(body);
}

export async function postToDataBackend<T = Record<string, unknown>>(
  body: Record<string, unknown>,
): Promise<T> {
  const backend = getDataBackend();
  if (backend === "cloudflare") {
    return postToCloudflare<T>(body);
  }
  return postToGas<T>(body);
}
