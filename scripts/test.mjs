import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, cp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { build, canonicalUrl, validateBatch } from './build.mjs'
import { effectiveStatus, filterOpportunities, statistics, todayInShanghai } from '../site/model.js'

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
  next.items[0].same_as = 'https://example.org/unseen'
  await writeFile(join(input, '2026-12-12--dot--check.json'), JSON.stringify(next))
  await assert.rejects(build(root, output), /same_as/)
  assert.equal(JSON.parse(await readFile(join(output, 'data.json'), 'utf8')).revision, 'second')
})

test('searches Chinese substrings and combines filters, expiry, sorting and statistics', () => {
  const today = todayInShanghai(new Date('2026-12-10T17:00:00Z'))
  assert.equal(today, '2026-12-11')
  const active = { ...item, id: 'a' }
  const expired = { ...item, id: 'b', title: '历史测试', deadline: '2026-12-10' }
  const filters = { query: '小程序 武汉', view: 'open', pool: 'cash', category: 'testing', sort: 'recent' }
  assert.deepEqual(filterOpportunities([active, expired], filters, today), [active])
  assert.deepEqual(filterOpportunities([active, expired], { ...filters, query: '', view: 'archive' }, today), [expired])
  assert.deepEqual(filterOpportunities([active, expired], { ...filters, query: '', view: 'all', sort: 'deadline' }, today), [expired, active])
  assert.deepEqual(filterOpportunities([active], { ...filters, category: 'games' }, today), [])
  assert.equal(effectiveStatus(active, '2026-12-20'), 'open')
  assert.equal(effectiveStatus(active, '2026-12-21'), 'expired')
  assert.deepEqual(statistics({ opportunities: [active, expired], archives: [batch, batch], sources: [] }, today).map(([, n]) => n), [2, 1, 1, 0])
})
