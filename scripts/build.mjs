import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { categories, editorialArchiveReasons, payTypes, pools, todayInShanghai } from '../site/model.js'

const producers = ['chatgpt', 'dot', 'codex']
const outcomes = ['complete', 'partial', 'failed']
const statuses = ['open', 'uncertain', 'closed']
const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
const datePattern = /^\d{4}-\d{2}-\d{2}$/

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function fields(value, names) {
  check(value && typeof value === 'object' && !Array.isArray(value), 'Expected an object')
  check(Object.keys(value).sort().join(',') === [...names].sort().join(','), 'Unexpected or missing fields')
}

function publicText(value, limit, empty = false) {
  const privatePattern = /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?<!\d)1[3-9]\d{9}(?!\d)|[\u0000-\u001f]/iu
  check(typeof value === 'string' && value === value.trim() && value.length <= limit &&
    (empty || value.length) && !privatePattern.test(value), 'Invalid public text or contact details')
}

function validDate(value) {
  return typeof value === 'string' && datePattern.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value)
}

function timestamp(value) {
  check(typeof value === 'string' && timestampPattern.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().replace('.000Z', 'Z') === value, 'Invalid UTC timestamp')
}

export function canonicalUrl(value) {
  check(typeof value === 'string' && value.length <= 1500 && value.startsWith('https://'), 'Expected public HTTPS URL')
  const url = new URL(value)
  const host = url.hostname
  check(!url.username && !url.password && !url.port &&
    /^[a-z0-9.-]+\.[a-z]{2,}$/u.test(host) && !/\.(local|internal|localhost|test|example|invalid)$/u.test(host),
  'Expected public host without credentials')
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) {
    check(!/token|session|email|phone|pass|secret|auth|signature|cookie|recipient/i.test(key), 'Sensitive URL parameter')
    if (/^utm_|^(fbclid|gclid|msclkid|spm)$/i.test(key)) url.searchParams.delete(key)
  }
  url.searchParams.sort()
  return url.href
}

function validateItem(item, date) {
  const keys = ['url', 'same_as', 'title', 'summary', 'pool', 'category', 'region', 'pay', 'deadline', 'status', 'checked_at', 'evidence']
  if (item && Object.hasOwn(item, 'source_item_id')) {
    keys.push('source_item_id')
    publicText(item.source_item_id, 80)
    check(typeof item.source_item_id === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(item.source_item_id),
      'Invalid public source item ID')
  }
  fields(item, keys)
  canonicalUrl(item.url)
  if (item.same_as !== null) canonicalUrl(item.same_as)
  publicText(item.title, 100)
  publicText(item.summary, 400)
  publicText(item.region, 60)
  publicText(item.evidence, 300)
  check(Object.hasOwn(pools, item.pool), 'Unknown opportunity pool')
  check(Object.hasOwn(categories, item.category), 'Unknown category')
  check(statuses.includes(item.status), 'Unknown verification status')
  check(item.deadline === null || validDate(item.deadline), 'Invalid deadline date')
  if (item.pay === null) {
    check(item.status !== 'open', 'Open opportunity requires verified monetization terms')
  } else {
    fields(item.pay, ['type', 'terms'])
    check(Object.hasOwn(payTypes, item.pay.type), 'Unknown pay type')
    publicText(item.pay.terms, 100)
  }
  timestamp(item.checked_at)
  check(todayInShanghai(new Date(item.checked_at)) === date, 'checked_at outside batch date')
}

function sourceIdentity(url, itemId) {
  return itemId === undefined ? url : `${url}#source_item_id=${itemId}`
}

export function validateBatch(batch, filename) {
  fields(batch, ['schema_version', 'date', 'producer', 'run_id', 'outcome', 'channels', 'note', 'items'])
  check(batch.schema_version === 1, 'Unsupported schema version')
  check(validDate(batch.date) && producers.includes(batch.producer) &&
    typeof batch.run_id === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(batch.run_id), 'Invalid batch identity')
  check(filename === `${batch.date}--${batch.producer}--${batch.run_id}.json`, 'Filename must match batch identity')
  check(outcomes.includes(batch.outcome), 'Unknown run outcome')
  publicText(batch.note, 240, batch.outcome === 'complete')
  check(Array.isArray(batch.channels) && batch.channels.length <= 60, 'Invalid channels')
  batch.channels.forEach(channel => {
    check(typeof channel === 'string' && /^[a-z0-9.-]+\.[a-z]{2,}$/u.test(channel), 'Expected source host')
  })
  check(new Set(batch.channels).size === batch.channels.length, 'Duplicate channels')
  check(Array.isArray(batch.items) && batch.items.length <= 50, 'Invalid items')
  check(batch.outcome !== 'failed' || batch.items.length === 0, 'Failed runs must contain no items')
  const seen = new Set()
  batch.items.forEach((item, index) => {
    try {
      validateItem(item, batch.date)
      const key = sourceIdentity(canonicalUrl(item.url), item.source_item_id)
      check(!seen.has(key), 'Duplicate source identity in batch')
      seen.add(key)
    } catch (error) {
      throw new Error(`Item ${index + 1}: ${error.message}`)
    }
  })
}

export async function build(root, output, revision = null) {
  const batchFolder = join(root, 'data', 'batches')
  const names = (await readdir(batchFolder)).filter(name => name !== '.gitkeep').sort()
  const sources = new Map()
  const archives = []
  const records = new Map()
  const aliases = new Map()
  const observations = []
  for (const name of names) {
    try {
      check(name.endsWith('.json'), 'Unexpected file in batch directory')
      const path = join(batchFolder, name)
      const raw = await readFile(path, 'utf8')
      check(Buffer.byteLength(raw) <= 120000, 'Batch too large')
      const batch = JSON.parse(raw)
      validateBatch(batch, name)
      archives.push({
        date: batch.date, run_id: batch.run_id, producer: batch.producer, outcome: batch.outcome,
        channels: batch.channels, note: batch.note, observations: batch.items.length, file: name,
      })
      for (const host of batch.channels) {
        if (!sources.has(host)) sources.set(host, { host, searches: 0, last_searched: null, opportunities: 0 })
        const source = sources.get(host)
        source.searches++
        source.last_searched = batch.date
      }
      for (const item of batch.items) observations.push({ ...item, batch: name, producer: batch.producer })
    } catch (error) {
      throw new Error(`${name}: ${error.message}`)
    }
  }
  observations.sort((a, b) => a.checked_at.localeCompare(b.checked_at) || a.batch.localeCompare(b.batch))
  for (const observation of observations) {
    const { same_as, ...fields } = observation
    const url = canonicalUrl(fields.url)
    const key = sourceIdentity(url, fields.source_item_id)
    const existing = aliases.get(key)
    const target = same_as === null ? null : aliases.get(sourceIdentity(canonicalUrl(same_as), fields.source_item_id))
    check(same_as === null || target, `${fields.batch}: same_as must reference an earlier observation`)
    check(!existing || !target || existing === target, `${fields.batch}: two existing opportunities need manual review`)
    const identity = existing ?? target ?? key
    aliases.set(key, identity)
    const item = { ...fields, url }
    if (!records.has(identity)) records.set(identity, [])
    const history = records.get(identity)
    check(!history.some(event => event.batch === fields.batch),
      `${fields.batch}: multiple observations of the same opportunity`)
    history.push(item)
  }
  const editorial = new Map()
  const editorialPath = join(root, 'data', 'editorial-archive.json')
  const editorialRaw = await readFile(editorialPath, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '[]'
    throw error
  })
  const editorialEntries = JSON.parse(editorialRaw)
  check(Array.isArray(editorialEntries), 'Expected editorial archive array')
  for (const entry of editorialEntries) {
    fields(entry, ['url', 'source_item_id', 'reason'])
    check(entry.source_item_id === null || (typeof entry.source_item_id === 'string' &&
      /^[a-z0-9][a-z0-9_-]{0,79}$/.test(entry.source_item_id)), 'Invalid editorial archive source item ID')
    check(Object.hasOwn(editorialArchiveReasons, entry.reason), 'Invalid editorial archive reason')
    const identity = aliases.get(sourceIdentity(canonicalUrl(entry.url), entry.source_item_id ?? undefined))
    check(identity && !editorial.has(identity), 'Unknown or duplicate editorial archive opportunity')
    editorial.set(identity, entry.reason)
  }
  const opportunities = [...records].map(([identity, history]) => {
    const last = history.at(-1)
    const reason = editorial.get(identity)
    const host = new URL(last.url).hostname
    if (!sources.has(host)) sources.set(host, { host, searches: 0, last_searched: null, opportunities: 0 })
    sources.get(host).opportunities++
    return {
      ...last, id: createHash('sha256').update(identity).digest('hex').slice(0, 20),
      first_seen: history[0].checked_at, history: [...history].reverse(),
      ...(reason ? { editorial_archive: reason } : {}),
    }
  }).sort((a, b) => b.checked_at.localeCompare(a.checked_at) || a.id.localeCompare(b.id))
  await mkdir(output, { recursive: true })
  for (const name of ['index.html', 'style.css', 'app.js', 'model.js']) {
    await cp(join(root, 'site', name), join(output, name))
  }
  const data = { schema_version: 1, revision, opportunities, archives: archives.reverse(), sources: [...sources.values()].sort((a, b) => a.host.localeCompare(b.host)) }
  const historyIndex = {
    schema_version: 1, revision,
    batches: data.archives.map(batch => batch.file),
    opportunities: opportunities.map(item => ({
      id: item.id, status: item.status, deadline: item.deadline,
      references: [...new Map(item.history.map(event => {
        const reference = { url: event.url, title: event.title }
        if (event.source_item_id !== undefined) reference.source_item_id = event.source_item_id
        return [JSON.stringify(reference), reference]
      })).values()],
    })),
  }
  await writeFile(join(output, 'data.json'), JSON.stringify(data) + '\n')
  await writeFile(join(output, 'history.json'), JSON.stringify(historyIndex) + '\n')
  return data
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const { opportunities, archives } = await build(root, join(root, 'dist'), process.env.RADAR_REVISION ?? null)
  console.log(`Built ${opportunities.length} opportunities from ${archives.length} batches`)
}
