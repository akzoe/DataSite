import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import { URL, fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import reference from './src/lib/output-fields.json' with { type: 'json' }
import { splitFields, type Reference } from './src/packages/inputs/shards.ts'

function outputFields(): Plugin {
  const assets = splitFields(reference as unknown as Reference).map((part) => {
    const source = JSON.stringify(part)
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 16)
    return { fileName: `assets/output-fields-${part.shard}-${hash}.json`, source }
  })
  const urls = assets.map(({ fileName }) => '/' + fileName)
  return {
    name: 'output-fields',
    config: () => ({ define: { __OUTPUT_FIELD_URLS__: JSON.stringify(urls) } }),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const asset = assets[urls.indexOf(req.url ?? '')]
        if (!asset) return next()
        res.setHeader('Content-Type', 'application/json')
        res.end(asset.source)
      })
    },
    generateBundle() {
      if (this.environment.name !== 'client') return
      for (const asset of assets) this.emitFile({ type: 'asset', ...asset })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare(), outputFields()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { minify: true, sourcemap: false },
})
