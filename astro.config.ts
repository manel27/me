import { defineConfig } from 'astro/config'

// Moving to a custom domain later: change these two lines and nothing else.
const site = 'https://manel27.github.io'
const base = '/me'

export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  // The content security policy (src/layouts/Page.astro) blocks inline code, so everything is a file.
  build: { inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 } },
})
