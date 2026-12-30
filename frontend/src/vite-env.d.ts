/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/**
 * Build-time environment variables. Vite exposes only `VITE_`-prefixed
 * variables to the browser, and they're inlined at build time.
 */
interface ImportMetaEnv {
  /**
   * Base URL of the Rudd API, without a trailing slash, e.g.
   * `https://api.rudd.jssa.fi`. Defaults to `http://localhost:8080` in
   * development. Production builds must set it.
   */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
