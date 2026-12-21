import { appendFile, readFile, writeFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { build, validateBatch, canonicalUrl } from './build.mjs'

const key = (item, url = item.url) => canonicalUrl(url) + '#' + (item.source_item_id ?? '')
const title = item => item.title.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '')
const terms = i => [i.status, i.deadline, i.pay?.type, i.pay?.terms, i.region].join('\n')

// A matching title alone cannot establish a cross-site identity.
export function prepare(input, name, data) {
  const match = /^(\d{4}-\d{2}-\d{2})--(first|daily)\.json$/.exec(name)
  if (!match) throw Error('Invalid receipt name')
  const [, date, run_id] = match
  const file = date + '--chatgpt--' + run_id + '.json'
  const batch = { ...input, schema_version: 1, date, producer: 'chatgpt', run_id }
  validateBatch({...batch, items: []}, file)
  if (!Array.isArray(batch.items) || batch.items.length > 50 ||
      (batch.outcome === 'failed' && batch.items.length)) throw Error('Invalid receipt items')
  if (run_id === 'first' && (batch.items.length !== 1 || batch.outcome !== 'partial'))
    throw Error('Expected one partial checkpoint')
  const urls = new Map(), titles = new Set(), used = new Set(), items = []
  for (const record of data.opportunities) for (const event of record.history) {
    urls.set(key(event), record)
    titles.add(title(event))
  }
  let skipped = 0, review = 0
  for (const item of batch.items) {
    validateBatch({...batch, items: [item]}, file)
    const prior = urls.get(key(item))
    const target = item.same_as && urls.get(key(item, item.same_as))
    if (item.same_as && (!target || (prior && prior !== target))) { review++; continue }
    const record = prior || target
    const id = record?.id ?? key(item)
    if (used.has(id)) { skipped++; continue }
    if (!record && titles.has(title(item)) && !item.source_item_id) { review++; continue }
    if (record && (item.checked_at <= record.checked_at || terms(record) === terms(item))) {
      skipped++; continue
    }
    used.add(id)
    titles.add(title(item))
    items.push(item)
  }
  batch.items = items
  if (review) batch.outcome = 'partial'
  if (review || skipped) {
    const prefix = '去重或旧快照 ' + skipped + '，待核对 ' + review + '。'
    batch.note = Array.from(prefix + batch.note).slice(0, 120).join('').trim()
  }
  validateBatch(batch, file)
  return { file, batch, review, skipped }
}

export async function ingest(root, { onRejected } = {}) {
  const inbox = join(root, 'data/inbox'), folder = join(root, 'data/batches')
  const existing = new Set(await readdir(folder))
  const names = (await readdir(inbox)).filter(n => /^\d{4}-\d{2}-\d{2}--(first|daily)\.json$/.test(n))
    .sort((a,b) => a.slice(0,10).localeCompare(b.slice(0,10)) || b.localeCompare(a))
  const temp = await mkdtemp(join(tmpdir(), 'radar-'))
  const created = [], rejected = []
  try {
    for (const name of names) {
      if (existing.has(name.replace('--','--chatgpt--'))) continue
      const data = await build(root, temp)
      try {
        const raw = await readFile(join(inbox, name), 'utf8')
        if (Buffer.byteLength(raw) > 120000) throw Error('Oversized receipt ' + name)
        const { file, batch, review, skipped } = prepare(JSON.parse(raw), name, data)
        await writeFile(join(folder,file), JSON.stringify(batch,null,2) + '\n', {flag:'wx'})
        created.push(file)
        await build(root, temp)
        console.log(file, { history: data.archives.length, accepted: batch.items.length, skipped, review })
      } catch (error) {
        if (error.code) throw error
        if (created.at(-1) === name.replace('--','--chatgpt--'))
          await rm(join(folder,created.pop()))
        rejected.push(name)
      }
    }
    if (rejected.length) await onRejected?.(rejected)
    return created
  } catch (error) {
    for (const file of created) await rm(join(folder,file))
    throw error
  } finally { await rm(temp,{recursive:true,force:true}) }
}

// Only the CLI owns workflow outputs. Importers may run inside the same Actions step.
async function reportRejected(names) {
  for (const name of names) {
    console.warn('::warning::Rejected receipt ' + name + ' (schema, size or identity check failed)')
  }
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, 'rejected=' + names.join(',') + '\n')
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  await ingest(process.cwd(), { onRejected: reportRejected })
}
