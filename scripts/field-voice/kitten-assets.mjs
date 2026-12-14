import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = new URL('../../', import.meta.url)
const files = JSON.parse(readFileSync(new URL('kitten-assets.json', import.meta.url)))

// Each file keeps the same URL across app releases unless its bytes change.
// Only the field voice worker may compile WebAssembly.
export const assets = Object.entries(files).map(([file, sha256]) => {
  const [key, ext] = file.split('.')
  const url = '/assets/kitten-' + key + '-' + sha256.slice(0, 16) + '.' + ext
  const path = fileURLToPath(new URL(key === 'runtime'
    ? 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'
    : 'src/lib/voice/kitten/' + file, root))
  return { key, url, sha256, path }
})

export function kittenAssets() {
  return {
    name: 'training-kitten-voice-assets',
    config() {
      const manifest = assets.map(({ key, url, sha256 }) => ({
        key, url, integrity: 'sha256-' + Buffer.from(sha256, 'hex').toString('base64')
      }))
      return { define: { __KITTEN_ASSETS__: JSON.stringify(manifest) } }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const asset = assets.find(a => a.url === req.url)
        if (!asset) return next()
        res.setHeader('Content-Type', asset.key === 'runtime' ? 'application/wasm' : 'application/octet-stream')
        res.end(readFileSync(asset.path))
      })
    },
    generateBundle() {
      for (const { url, path, sha256 } of assets) {
        const source = readFileSync(path)
        if (createHash('sha256').update(source).digest('hex') !== sha256) this.error('Unexpected voice file at ' + path)
        this.emitFile({ type: 'asset', fileName: url.slice(1), source })
      }
    }
  }
}
