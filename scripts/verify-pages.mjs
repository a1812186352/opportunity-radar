import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { todayInShanghai } from '../site/model.js'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const assets = new Map([
  ['index.html', 'text/html'], ['app.js', /(?:java|ecma)script/], ['model.js', /(?:java|ecma)script/],
  ['style.css', 'text/css'], ['data.json', 'application/json'], ['history.json', 'application/json'],
])

export async function verifyPages(base, expected, { fetcher = fetch, attempts = 1, interval = 5000 } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const findings = await Promise.all([...assets].map(async ([file, type]) => {
      try {
        const url = new URL(file, base)
        url.searchParams.set('radar_verify', `${expected.revision}-${Date.now()}-${attempt}`)
        const response = await fetcher(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) })
        if (!response.ok) return `${file}: HTTP ${response.status}`
        const contentType = response.headers.get('content-type') ?? ''
        if (typeof type === 'string' ? !contentType.startsWith(type) : !type.test(contentType)) {
          return `${file}: unexpected content type`
        }
        const bytes = Buffer.from(await response.arrayBuffer())
        if (digest(bytes) === expected.assets[file]) return null
        if (file.endsWith('.json')) {
          const served = JSON.parse(bytes.toString())
          return `${file}: digest mismatch (served revision ${String(served.revision ?? 'unknown').slice(0, 40)})`
        }
        return `${file}: digest mismatch`
      } catch (error) {
        return `${file}: ${error.name} (${error.cause?.code ?? error.message})`
      }
    }))
    const errors = findings.filter(Boolean)
    if (!errors.length) return
    console.log(`Pages verification attempt ${attempt}/${attempts}: ${errors.join('; ')}`)
    if (attempt === attempts) throw new Error('Public Pages files do not match the built snapshot')
    await delay(interval)
  }
}

export function checkDailyBatch(data, today) {
  const name = `${today}--chatgpt--daily.json`
  const batch = data.archives.find(entry => entry.file === name)
  if (!batch) throw new Error(`Missing daily GitHub batch: ${name}`)
  if (batch.outcome === 'failed') throw new Error(`Search reported failed: ${name}`)
  return { name, outcome: batch.outcome, observations: batch.observations }
}

async function expectedSnapshot() {
  const dist = new URL('../dist/', import.meta.url)
  const entries = await Promise.all([...assets.keys()].map(async file => [file, digest(await readFile(new URL(file, dist)))]))
  const data = JSON.parse(await readFile(new URL('data.json', dist), 'utf8'))
  if (!/^[0-9a-f]{40}$/.test(data.revision)) throw new Error('Expected a full Git revision in dist/data.json')
  return { revision: data.revision, assets: Object.fromEntries(entries), archives: data.archives }
}

async function main() {
  const expected = await expectedSnapshot()
  await verifyPages(process.env.RADAR_PAGES_URL, expected, { attempts: 9 })
  console.log(`Verified public Pages snapshot ${expected.revision} with ${expected.archives.length} batches`)
  if (process.argv.includes('--daily')) {
    const daily = checkDailyBatch(expected, todayInShanghai())
    console.log(`Daily batch ${daily.name}: ${daily.outcome} (${daily.observations} observations)`)
    if (daily.outcome === 'partial') console.log('::warning::Daily search reported partial results; see the batch note.')
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
