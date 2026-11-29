/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_NEX_API_URL?: string;
  readonly VITE_NEX_APP_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
