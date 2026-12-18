/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ENABLE_INVENTORY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
