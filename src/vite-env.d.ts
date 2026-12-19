/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_DEFAULT_APP_MODE?: 'live' | 'demo';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
