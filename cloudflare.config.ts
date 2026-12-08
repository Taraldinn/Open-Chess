import { bindings, defineConfig, defineWorker } from "cf/config";
import { createWorkersResponseStoreServiceBindingConfig } from "@vinext/cloudflare/cache/config";

// Worker names. The response store must be deployed before the main Worker,
// because the main Worker binds to it.
const WORKER_NAME = "swiss";
const RESPONSE_STORE_NAME = "swiss-response-store";
const COMPATIBILITY_DATE = "2026-10-29";

// Variables and secrets (Supabase, VAPID, SMTP, ...) live in the Cloudflare
// dashboard under "Variables and Secrets". Do not declare them here.

const responseStore = await createWorkersResponseStoreServiceBindingConfig({
  worker: {
    name: RESPONSE_STORE_NAME,
    compatibilityDate: COMPATIBILITY_DATE,
    compatibilityFlags: ["nodejs_compat"],
  },
  bucket: `${RESPONSE_STORE_NAME}-cache-bodies`,
});

export const responseStoreServiceBinding = responseStore.serviceBindingWorker;

export default defineConfig({
  worker: defineWorker({
    ...responseStore.applicationWorker,
    name: WORKER_NAME,
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: COMPATIBILITY_DATE,
    compatibilityFlags: ["nodejs_compat"],
    domains: ["swiss.mimentbd.com"],
    // Match the dashboard, which keeps the workers.dev URL and preview URLs on.
    workersDev: true,
    previewUrls: true,
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ...responseStore.applicationWorker.env,
      ASSETS: bindings.assets(),
      IMAGES: bindings.images(),
    },
    observability: {
      enabled: false,
      headSamplingRate: 1,
      redactQueryString: false,
      logs: {
        enabled: true,
        headSamplingRate: 1,
        invocationLogs: true,
        persist: true,
      },
      traces: {
        enabled: true,
        headSamplingRate: 1,
        persist: true,
      },
      issues: {
        enabled: true,
      },
    },
  }),
});
