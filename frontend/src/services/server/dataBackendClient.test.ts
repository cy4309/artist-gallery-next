import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatCloudflareFetchError,
  getCloudflareDataApiHost,
  getDataBackend,
  isCloudflareDataApiLocalhost,
} from "./dataBackendClient";

describe("dataBackendClient diagnostics", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads backend from DATA_BACKEND", () => {
    vi.stubEnv("DATA_BACKEND", "cloudflare");
    vi.stubEnv("CF_DATA_API_URL", "");
    expect(getDataBackend()).toBe("cloudflare");

    vi.stubEnv("DATA_BACKEND", "gas");
    expect(getDataBackend()).toBe("gas");
  });

  it("falls back to cloudflare when CF_DATA_API_URL is set", () => {
    vi.stubEnv("DATA_BACKEND", "");
    vi.stubEnv(
      "CF_DATA_API_URL",
      "https://cyc-data-api.cyc-studio.workers.dev",
    );
    expect(getDataBackend()).toBe("cloudflare");
    expect(getCloudflareDataApiHost()).toBe(
      "cyc-data-api.cyc-studio.workers.dev",
    );
  });

  it("detects localhost Worker URLs", () => {
    vi.stubEnv("CF_DATA_API_URL", "http://127.0.0.1:8787");
    expect(isCloudflareDataApiLocalhost()).toBe(true);
    expect(formatCloudflareFetchError(new Error("fetch failed"))).toContain(
      "127.0.0.1:8787",
    );
    expect(formatCloudflareFetchError(new Error("fetch failed"))).toContain(
      "localhost",
    );
  });

  it("includes undici cause in fetch error text", () => {
    vi.stubEnv(
      "CF_DATA_API_URL",
      "https://cyc-data-api.cyc-studio.workers.dev",
    );
    const err = new Error("fetch failed") as Error & { cause?: Error };
    err.cause = new Error("ECONNREFUSED");
    expect(formatCloudflareFetchError(err)).toContain("ECONNREFUSED");
    expect(formatCloudflareFetchError(err)).toContain(
      "cyc-data-api.cyc-studio.workers.dev",
    );
  });
});
