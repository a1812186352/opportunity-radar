import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { mkdtemp, mkdir, writeFile, cp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { build, canonicalUrl, validateBatch } from './build.mjs'
import { effectiveStatus, filterOpportunities, readPersonalProgress, reviewReasons, savePersonalProgress, statistics, todayInShanghai } from '../site/model.js'
import { checkDailyBatch, verifyPages } from './verify-pages.mjs'

const item = {
  url: 'https://example.org/posts/7?utm_source=agent#details', same_as: null, title: '小程序测试任务',
  summary: '提供可用性反馈', pool: 'cash', category: 'testing', region: '武汉',
  pay: { type: 'fixed', terms: '人民币 150 元' }, deadline: '2026-12-20',
  status: 'open', checked_at: '2026-12-10T17:00:00Z', evidence: '主办方公告明确报酬和截止日期',
}
const batch = {
  schema_version: 1, date: '2026-12-11', producer: 'chatgpt', run_id: 'daily',
  outcome: 'complete', channels: ['example.org'], note: '', items: [item],
}
const firstName = '2026-12-11--chatgpt--daily.json'

test('normalizes original URLs, preserves identifiers, rejects restricted URLs', () => {
  assert.equal(canonicalUrl(item.url), 'https://example.org/posts/7')
  assert.equal(canonicalUrl('https://example.org/?b=2&a=1&gclid=tag'), 'https://example.org/?a=1&b=2')
  assert.throws(() => canonicalUrl('javascript:alert(1)'))
  assert.throws(() => canonicalUrl('https://example.org/?access_token=sensitive'))
})

test('rejects invalid batches and permits an empty failed run', () => {
  assert.doesNotThrow(() => validateBatch(batch, firstName))
  assert.doesNotThrow(() => validateBatch({ ...batch, outcome: 'failed', note: '检索失败', items: [] }, firstName))
  assert.throws(() => validateBatch({ ...batch, private_notes: '私有' }, firstName))
  assert.throws(() => validateBatch({ ...batch, note: 'name@example.org' }, firstName))
  assert.throws(() => validateBatch({ ...batch, items: [item, { ...item, url: 'https://example.org/posts/7' }] }, firstName))
  assert.throws(() => validateBatch({ ...batch, items: [{ ...item, checked_at: '2026-12-12T12:00:00Z' }] }, firstName))
  assert.throws(() => validateBatch({ ...batch, items: [{ ...item, pay: null }] }, firstName))
})

test('immutable batches build deduplicated records, history, logs and sources', async t => {
  const root = await mkdtemp(join(tmpdir(), 'radar-test-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  const input = join(root, 'data', 'batches')
  await mkdir(input, { recursive: true })
  await cp(new URL('../site', import.meta.url), join(root, 'site'), { recursive: true })
  const next = { ...batch, date: '2026-12-12', producer: 'dot', run_id: 'check', items: [
    { ...item, url: 'https://news.example.org/jobs/7', same_as: item.url,
      checked_at: '2026-12-12T09:00:00Z', status: 'closed', evidence: '原公告标明已关闭' },
  ] }
  const output = join(root, 'dist')
  await writeFile(join(input, firstName), JSON.stringify(batch))
  const initial = await build(root, output, 'first')
  await writeFile(join(input, '2026-12-12--dot--check.json'), JSON.stringify(next))
  const data = await build(root, output, 'second')
  assert.equal(data.opportunities.length, 1)
  assert.equal(data.opportunities[0].id, initial.opportunities[0].id)
  assert.equal(data.opportunities[0].status, 'closed')
  assert.deepEqual(data.opportunities[0].history.map(record => record.producer), ['dot', 'chatgpt'])
  assert.deepEqual(data.archives.map(log => log.date), ['2026-12-12', '2026-12-11'])
  assert.deepEqual(data.sources.map(source => [source.host, source.searches, source.opportunities]),
    [['example.org', 2, 0], ['news.example.org', 0, 1]])
  assert.deepEqual(JSON.parse(await readFile(join(output, 'data.json'), 'utf8')), data)
  const index = JSON.parse(await readFile(join(output, 'history.json'), 'utf8'))
  assert.equal(index.revision, 'second')
  assert.deepEqual(index.batches, ['2026-12-12--dot--check.json', firstName])
  assert.deepEqual(index.opportunities[0].references.map(ref => ref.url),
    ['https://news.example.org/jobs/7', 'https://example.org/posts/7'])
  next.items[0].same_as = 'https://example.org/unseen'
  await writeFile(join(input, '2026-12-12--dot--check.json'), JSON.stringify(next))
  await assert.rejects(build(root, output), /same_as/)
  assert.equal(JSON.parse(await readFile(join(output, 'data.json'), 'utf8')).revision, 'second')
})

test('keeps separate public listings on the same page and deduplicates each across runs', async t => {
  const root = await mkdtemp(join(tmpdir(), 'radar-listings-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  const input = join(root, 'data', 'batches')
  await mkdir(input, { recursive: true })
  await cp(new URL('../site', import.meta.url), join(root, 'site'), { recursive: true })
  const first = { ...item, source_item_id: 'listing-3299' }
  const other = { ...item, source_item_id: 'listing-3340' }
  const observed = { ...first, checked_at: '2026-12-12T03:00:00Z', status: 'closed' }
  const fresh = { ...batch, date: '2026-12-12', items: [observed] }
  await writeFile(join(input, firstName), JSON.stringify({ ...batch, items: [first, other] }))
  await writeFile(join(input, '2026-12-12--chatgpt--daily.json'), JSON.stringify(fresh))
  const data = await build(root, join(root, 'dist'), 'test')
  assert.equal(data.opportunities.length, 2)
  assert.deepEqual(data.opportunities.map(o => [o.source_item_id, o.history.length]), [['listing-3299', 2], ['listing-3340', 1]])
  assert.throws(() => validateBatch({ ...batch, items: [first, first] }, firstName), /Duplicate source identity/)
  assert.throws(() => validateBatch({ ...batch, items: [{ ...first, source_item_id: 'hidden contact' }] }, firstName), /source item ID/)
})

test('verifies served files, retries stale CDN bytes and distinguishes a missing daily batch', async () => {
  const types = { 'index.html': 'text/html', 'app.js': 'application/javascript', 'model.js': 'text/javascript',
    'style.css': 'text/css', 'data.json': 'application/json', 'history.json': 'application/json' }
  const body = '{"revision":"test"}'
  const expected = { revision: 'test', assets: Object.fromEntries(Object.keys(types).map(
    file => [file, createHash('sha256').update(body).digest('hex')])) }
  let calls = 0
  const fetcher = async url => {
    const file = url.pathname.split('/').at(-1)
    const stale = calls++ < Object.keys(types).length && file === 'data.json'
    return new Response(stale ? '{"revision":"old"}' : body, { headers: { 'content-type': types[file] } })
  }
  await verifyPages('https://example.org/site/', expected, { fetcher, attempts: 2, interval: 0 })
  assert.equal(calls, 12)
  await assert.rejects(verifyPages('https://example.org/site/', expected,
    { fetcher: async () => new Response('unavailable', { status: 503 }) }), /do not match/)
  assert.throws(() => checkDailyBatch({ archives: [] }, batch.date), /Missing daily/)
  assert.throws(() => checkDailyBatch({ archives: [{ file: firstName, outcome: 'failed' }] }, batch.date), /Search reported failed/)
  assert.equal(checkDailyBatch({ archives: [{ file: firstName, outcome: 'partial' }] }, batch.date).outcome, 'partial')
})

test('distinguishes primary, bounded Dot recovery and unrelated manual batches', () => {
  const archive = (file, outcome, observations) => ({ file, outcome, observations })
  const day = '2026-12-15'
  const primary = outcome => archive(`${day}--chatgpt--daily.json`, outcome, outcome === 'complete' ? 0 : 1)
  const fallback = archive(`${day}--dot--daily-recovery.json`, 'partial', 1)
  const audit = (...archives) => checkDailyBatch({ archives }, day)
  assert.throws(() => audit(archive(`${day}--dot--manual-review.json`, 'partial', 1)), /Missing daily/)
  assert.throws(() => audit({ ...fallback, outcome: 'failed' }), /Missing daily/)
  assert.equal(audit(fallback).primaryOutcome, 'missing')
  assert.equal(audit(primary('failed'), fallback).primaryOutcome, 'failed')
  assert.equal(audit({ ...primary('partial'), observations: 0 }, fallback).recovered, true)
  assert.equal(audit(primary('partial'), fallback).recovered, false)
  assert.equal(audit(primary('complete'), fallback).recovered, false)
})

test('searches Chinese substrings and combines filters, expiry, sorting and statistics', () => {
  const today = todayInShanghai(new Date('2026-12-10T17:00:00Z'))
  assert.equal(today, '2026-12-11')
  const active = { ...item, id: 'a' }
  const expired = { ...item, id: 'b', title: '历史测试', deadline: '2026-12-10' }
  const filters = { query: '小程序 武汉', view: 'open', pool: 'cash', category: 'testing', sort: 'recent' }
  assert.deepEqual(filterOpportunities([active, expired], filters, today), [active])
  assert.deepEqual(filterOpportunities([active, expired], { ...filters, query: '', view: 'archive' }, today), [expired])
  assert.deepEqual(filterOpportunities([active, expired], { ...filters, query: '', view: 'all', sort: 'deadline' }, today), [active])
  assert.deepEqual(filterOpportunities([active], { ...filters, category: 'games' }, today), [])
  assert.equal(effectiveStatus(active, '2026-12-20'), 'open')
  assert.equal(effectiveStatus(active, '2026-12-21'), 'expired')
  assert.deepEqual(statistics({ opportunities: [active, expired], archives: [batch, batch], sources: [] }, today).map(([, n]) => n), [1, 1, 1, 0])
})

test('review queue includes uncertain or stale public observations and excludes archives', () => {
  const today = '2026-12-13'
  const checked_at = '2026-12-06T15:59:00Z'
  const stale = { ...item, id: 'old', checked_at }
  const fresh = { ...item, id: 'fresh', checked_at: '2026-12-06T16:00:00Z' }
  const uncertain = { ...fresh, id: 'uncertain', status: 'uncertain' }
  const expired = { ...stale, id: 'expired', deadline: '2026-12-12' }
  const closed = { ...stale, id: 'closed', status: 'closed' }
  const filters = { query: '', view: 'review', pool: '', category: '', sort: 'recent' }
  assert.deepEqual(reviewReasons(stale, today), ['距上次核验已满 7 天'])
  assert.deepEqual(reviewReasons(uncertain, today), ['资格或报酬待确认'])
  assert.deepEqual(filterOpportunities([stale, fresh, uncertain, expired, closed], filters, today), [uncertain, stale])
  assert.deepEqual(filterOpportunities([stale, fresh, uncertain, expired, closed], { ...filters, view: 'archive' }, today), [closed, expired])
})

test('personal progress is explicit, persisted by ID, clearable and independent of public status', () => {
  let saved = null
  const storage = { getItem: () => saved, setItem: (_, data) => { saved = data } }
  const progress = readPersonalProgress(storage)
  const publicItem = { ...item, id: 'jingzhou-demo' }
  assert.equal(progress[publicItem.id], undefined)
  assert.equal(savePersonalProgress(storage, progress, publicItem.id, 'draft'), true)
  assert.equal(readPersonalProgress(storage)[publicItem.id], 'draft')
  assert.equal(savePersonalProgress(storage, progress, publicItem.id, 'submitted'), true)
  assert.equal(readPersonalProgress(storage)[publicItem.id], 'submitted')
  assert.equal(effectiveStatus(publicItem, '2026-12-12'), 'open')
  assert.equal(savePersonalProgress(storage, progress, publicItem.id, 'not-allowed'), false)
  assert.equal(savePersonalProgress({ setItem: () => { throw new Error('unavailable') } }, progress, publicItem.id, ''), false)
  assert.equal(progress[publicItem.id], 'submitted')
  assert.equal(savePersonalProgress(storage, progress, publicItem.id, ''), true)
  assert.equal(readPersonalProgress(storage)[publicItem.id], undefined)
  assert.equal(Object.keys(readPersonalProgress({ getItem: () => '{bad json' })).length, 0)
})


test('editorial archive preserves public status and excludes the record from active, review, and active stats', () => {
  const today = '2026-12-19'
  const item = {
    id: 'editorial-fixture', title: '范围外测试', category: 'testing', pool: 'cash',
    status: 'open', deadline: '2027-01-01', checked_at: '2026-12-10T04:00:00Z',
    editorial_archive: 'eligibility',
  }
  const filters = { query: '', pool: '', category: '', sort: 'deadline' }
  assert.equal(effectiveStatus(item, today), 'open')
  assert.deepEqual(reviewReasons(item, today), [])
  for (const view of ['all', 'open', 'review', 'uncertain']) {
    assert.deepEqual(filterOpportunities([item], { ...filters, view }, today), [])
  }
  assert.deepEqual(filterOpportunities([item], { ...filters, view: 'archive' }, today), [item])
  assert.deepEqual(statistics({ opportunities: [item], archives: [], sources: [] }, today).slice(0, 2).map(([, n]) => n), [0, 0])
})

import { ingest, prepare } from './ingest.mjs'
import * as fsInbox from 'node:fs/promises'
import { tmpdir as inboxTmp } from 'node:os'
import { join as inboxPath } from 'node:path'
import { test as inboxTest } from 'node:test'
import checkInbox from 'node:assert/strict'

inboxTest('checkpoint, replay, changed terms, ambiguous titles and invalid input isolation', async t => {
  const root = await fsInbox.mkdtemp(inboxPath(inboxTmp(),'daily-'))
  t.after(() => fsInbox.rm(root,{recursive:true,force:true}))
  const folder = inboxPath(root,'data/batches'), inbox = inboxPath(root,'data/inbox')
  await fsInbox.mkdir(folder,{recursive:true})
  await fsInbox.mkdir(inbox)
  await fsInbox.cp('site',inboxPath(root,'site'),{recursive:true})
  const sample = JSON.parse(await fsInbox.readFile('data/batches/2026-12-19--dot--daily-recovery.json','utf8'))
  const item = sample.items[0]
  const first = {outcome:'partial',channels:sample.channels,note:'首条核验',items:[item]}
  const save = (name,value) => fsInbox.writeFile(inboxPath(inbox,name),JSON.stringify(value))
  await save('2026-12-18--daily.json',{})
  await save('2026-12-19--first.json',first)
  await save('2026-12-19--daily.json',{...first,outcome:'complete',items:[item,item]})
  checkInbox.deepEqual(await ingest(root),['2026-12-19--chatgpt--first.json','2026-12-19--chatgpt--daily.json'])
  checkInbox.deepEqual(await ingest(root),[])
  const daily = JSON.parse(await fsInbox.readFile(inboxPath(folder,'2026-12-19--chatgpt--daily.json')))
  checkInbox.equal(daily.items.length,0)
  const history = {opportunities:[{...item,id:'prior',history:[item]}]}
  const run = changes => prepare({...first,items:[{...item,checked_at:'2026-12-20T03:00:00Z',...changes}]},'2026-12-20--daily.json',history)
  checkInbox.equal(run({url:'https://www.example.org/new'}).review,1)
  checkInbox.equal(run({deadline:'2027-05-01'}).batch.items.length,1)
  checkInbox.equal(run({url:item.url+'?utm_source=abc'}).skipped,1)
  checkInbox.throws(()=>run({summary:'mail@example.org'}))
  checkInbox.throws(()=>run({checked_at:item.checked_at}))
  checkInbox.throws(()=>checkDailyBatch({archives:[{file:'2026-12-19--chatgpt--first.json'}]},'2026-12-19'),/Checkpoint/)
})

test('only CLI ingestion exports rejected receipts to the Actions step', async t => {
  const root = await mkdtemp(join(tmpdir(), 'radar-output-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'data/batches'), { recursive: true })
  await mkdir(join(root, 'data/inbox'))
  await cp('site', join(root, 'site'), { recursive: true })
  const receipt = '2026-12-18--daily.json'
  await writeFile(join(root, 'data/inbox', receipt), '{}')
  const output = join(root, 'step-output')
  await writeFile(output, 'prior=ok\n')

  // Tests inherit the same output path as the CLI in process-inbox.sh.
  const script = new URL('./ingest.mjs', import.meta.url)
  const run = args => {
    const child = spawnSync(process.execPath, args, {
      cwd: root, encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: output },
    })
    assert.equal(child.status, 0, child.stderr)
    return child.stderr
  }
  const imported = run(['--input-type=module', '-e',
    'import { ingest } from ' + JSON.stringify(script.href) + '; await ingest(process.cwd())'])
  assert.equal(await readFile(output, 'utf8'), 'prior=ok\n')
  assert.doesNotMatch(imported, /::warning::/)
  assert.match(run([fileURLToPath(script)]), /::warning::Rejected receipt/)
  assert.equal(await readFile(output, 'utf8'), 'prior=ok\nrejected=' + receipt + '\n')
})
