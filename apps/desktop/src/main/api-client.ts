import { healthPath, healthResponse } from "@rice-anime/shared";
import type { ApiStatus } from "../shared/ipc.ts";

const timeoutMs = 5000;

interface ApiClientOptions {
  baseUrl: string;
  fetch: typeof fetch;
}

/** Único lugar del escritorio que habla HTTP con la API. */
export function createApiClient({ baseUrl, fetch }: ApiClientOptions) {
  return {
    async getStatus(): Promise<ApiStatus> {
      try {
        const response = await fetch(new URL(healthPath, baseUrl), {
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) return "unavailable";
        return healthResponse.parse(await response.json()).status;
      } catch {
        return "unavailable";
      }
    },
  };
}
