import { assets } from './field-voice/kitten-assets.mjs'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const directory = fileURLToPath(new URL('../dist/', import.meta.url))
const expectedDemo = process.argv.includes('--demo')
async function files(directory) {
  return (
    await Promise.all(
      (await readdir(directory, { withFileTypes: true })).map((entry) =>
        entry.isDirectory() ? files(resolve(directory, entry.name)) : resolve(directory, entry.name)
      )
    )
  ).flat()
}
const paths = await files(directory)
if (paths.includes(resolve(directory, 'sw.js')) === expectedDemo)
  throw new Error('Offline shell must exist only in the production build')
const scripts = paths.filter((path) => path.endsWith('.js'))
const scriptContents = await Promise.all(scripts.map((path) => readFile(path, 'utf8')))
const text = scriptContents.join('\n')
const binaries = paths.filter(path => /\.(wasm|onnx|bin)$/.test(path))
const workers = scripts.filter(path => /^field-voice-worker-[a-zA-Z0-9_-]+\.js$/.test(basename(path)))
if (binaries.length !== assets.length || workers.length !== 1)
  throw new Error('Expected a single voice worker and the pinned KittenTTS assets')
const sw = expectedDemo ? '' : await readFile(resolve(directory, 'sw.js'), 'utf8')
if (!expectedDemo && !sw.includes(basename(workers[0])))
  throw new Error('The offline shell must include the voice worker')
for (const { url, sha256 } of assets) {
  const data = await readFile(resolve(directory, url.slice(1)))
  const integrity = 'sha256-' + Buffer.from(sha256, 'hex').toString('base64')
  if (createHash('sha256').update(data).digest('hex') !== sha256 || !text.includes(integrity) || !text.includes(url))
    throw new Error('Voice integrity or URL differs from the packaged model ' + url)
  if (sw.includes(basename(url))) throw new Error('The voice download must remain optional')
}
const containsDemo = text.includes('SYNTHETIC_TRAINING_DEMO_ONLY')
if (text.includes('LOCAL_PRIVATE_TRAINING_PREVIEW_ONLY'))
  throw new Error('Private local preview module present in build')
if (containsDemo !== expectedDemo)
  throw new Error(`Sample module ${expectedDemo ? 'missing from demo' : 'present in default'} build`)
const containsSampleMedia = paths.includes(resolve(directory, 'media/sample-playback'))
if (containsSampleMedia !== expectedDemo)
  throw new Error(`Sample media ${expectedDemo ? 'missing from demo' : 'present in default'} build`)
if (paths.some((path) => /exercise-media|\.map$/.test(path)))
  throw new Error('Unexpected source map or inherited exercise media in build')
if (!paths.includes(resolve(directory, 'fonts/OFL.txt'))) throw new Error('Font license missing from distribution')
const source = await readFile(resolve(directory, 'source.html'), 'utf8')
if (!source.includes('Corresponding application source')) throw new Error('Corresponding-source notice missing')
if (/^[a-f0-9]{40}$/.test(process.env.APP_BUILD || '') && !source.includes(`https://github.com/dafepro/touchpoint-training/tree/${process.env.APP_BUILD}"`))
  throw new Error('Source notice revision differs from build')
console.log(`Verified ${expectedDemo ? 'explicit demo' : 'default no-sample'} build (${scripts.length} script files).`)
