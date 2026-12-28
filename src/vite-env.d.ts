interface ImportMetaEnv {
  readonly VITE_ENABLE_INVENTORY?: string
  readonly VITE_APP_VERSION?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
