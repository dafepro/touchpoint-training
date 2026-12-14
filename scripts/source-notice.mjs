import { readFileSync } from 'node:fs'

const repository = 'https://github.com/dafepro/touchpoint-training'

export function sourceNotice(revision = 'local') {
  const voiceNotice = readFileSync(new URL('./field-voice/NOTICE.txt', import.meta.url), 'utf8')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const ref = /^[a-f0-9]{40}$/.test(revision) ? revision : 'main'
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>QuickTrack Training source</title>
<main><h1>QuickTrack Training source</h1>
<p>This application is free software under the GNU AGPL, version 3 or later.</p>
<p><a href="${repository}/tree/${ref}">Corresponding application source</a></p>
<p><a href="${repository}/archive/${ref}.tar.gz">Download corresponding repository source</a></p>
<p>Based on <a href="https://github.com/dafepro/openGym">Uplift</a>, a fork of <a href="https://github.com/DuarteSantos8/openGym">openGym</a> by Duarte Santos.</p>
<p><a href="/licenses/AGPL-3.0.txt">GNU AGPL license</a></p>
<details><summary>On-device field voice credits and licenses</summary>
<p>The English coach uses prerecorded speech generated with Kokoro-82M (af_heart, Apache 2.0). CMU Flite and its US English SLT voice handle new phrases on this device.</p>
<p>${voiceNotice.trim().replace(/\n(?:[ \t]*\n)+/g, '</p><p>')}</p></details>
<p>Application revision: <code>${ref}</code>. Private family content and access credentials are not part of this public code release.</p>
</main></html>\n`
}

export function sourceNoticePlugin(revision) {
  return {
    name: 'training-corresponding-source',
    apply: 'build',
    generateBundle() { this.emitFile({ type: 'asset', fileName: 'source.html', source: sourceNotice(revision) }) }
  }
}
