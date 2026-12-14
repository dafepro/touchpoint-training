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
const packs = paths.filter(path => /^field-voice-[a-zA-Z0-9_-]{8,}\.wasm$/.test(basename(path)))
const voiceWorker = scripts.find(path => /^field-voice-worker-[a-zA-Z0-9_-]+\.js$/.test(basename(path)))
const phrases = scripts.find(path => /^neural-phrases-worker-[a-zA-Z0-9_-]+\.js$/.test(basename(path)))
const dictionary = await readFile(new URL('../src/lib/voice/neural-phrases.json', import.meta.url))
if (!phrases || !text.includes(createHash('sha256').update(dictionary).digest('hex')))
  throw new Error('Expected an optional neural voice dictionary with its own cache revision')
const cues = JSON.parse(dictionary)
const phraseChunk = scriptContents[scripts.indexOf(phrases)]
for (const line of ['Three.', 'Two.', 'One.', 'Go!']) {
  if (!cues[line] || !phraseChunk.includes(cues[line]))
    throw new Error('Missing neural countdown clip in the optional voice dictionary')
}
if (packs.length !== 1 || !voiceWorker) throw new Error('Separate field voice worker or voice pack missing')
const integrity = 'sha256-' + createHash('sha256').update(await readFile(packs[0])).digest('base64')
if (!text.includes(integrity)) throw new Error('Voice integrity differs from the packaged model')
if (!expectedDemo) {
  const sw = await readFile(resolve(directory, 'sw.js'), 'utf8')
  if (!sw.includes(basename(voiceWorker)) || sw.includes(basename(packs[0])))
    throw new Error('The offline shell must include the voice worker and leave the voice download optional')
  if (sw.includes(basename(phrases)))
    throw new Error('The offline shell must leave the neural phrases optional')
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
