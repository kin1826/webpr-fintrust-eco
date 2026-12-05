/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FINTRUST_AUTH_MODE?: string;
  readonly VITE_FINTRUST_V2_SAMPLE_EMAILS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
