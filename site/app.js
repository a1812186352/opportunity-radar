import { categories, effectiveStatus, filterOpportunities, payTypes, pools, statistics, statuses, todayInShanghai } from './model.js'

const get = id => document.getElementById(id)
const dateTime = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short' })
const outcomes = { complete: '已完成', partial: '部分完成', failed: '搜索失败' }
const producers = { chatgpt: 'ChatGPT 定时任务', dot: 'Dot', codex: 'Codex' }

function el(tag, text, className) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  return node
}

function empty(message) {
  return el('p', message, 'empty')
}

function options(id, values) {
  for (const [value, label] of Object.entries(values)) get(id).add(new Option(label, value))
}

function original(url, label = '查看原始公告') {
  const link = el('a', label)
  const parsed = new URL(url)
  if (parsed.protocol === 'https:') link.href = url
  link.rel = 'noopener noreferrer'
  link.target = '_blank'
  return link
}

function card(item, today) {
  const article = el('article', undefined, 'entry')
  article.id = `opportunity-${item.id}`
  const heading = el('div', undefined, 'entry-header')
  heading.append(el('h3', item.title), el('span', statuses[effectiveStatus(item, today)], 'badge'))
  const pay = item.pay ? `${payTypes[item.pay.type]} · ${item.pay.terms}` : '报酬待确认'
  const deadline = item.deadline ? `截止 ${item.deadline}` : '截止日未公布'
  article.append(heading, el('p', [pools[item.pool], categories[item.category], item.region].join(' / '), 'meta'),
    el('p', item.summary), el('p', `${pay} ｜ ${deadline}`),
    el('p', `首次发现 ${dateTime.format(new Date(item.first_seen))} · 最近核验 ${dateTime.format(new Date(item.checked_at))}`, 'meta'),
    original(item.url))
  const details = el('details')
  const history = el('ul')
  for (const event of item.history) {
    const row = el('li', `${dateTime.format(new Date(event.checked_at))} · ${producers[event.producer]} · ${statuses[event.status]} · ${event.evidence} `)
    row.append(original(event.url, '原文'))
    history.append(row)
  }
  details.append(el('summary', `核验记录（${item.history.length}）`), history)
  article.append(details)
  return article
}

function renderArchive(archives) {
  const month = get('month').value
  const groups = new Map()
  for (const batch of archives) {
    if (month && !batch.date.startsWith(month)) continue
    if (!groups.has(batch.date)) groups.set(batch.date, [])
    groups.get(batch.date).push(batch)
  }
  const days = [...groups].map(([date, batches]) => {
    const day = el('details', undefined, 'entry')
    const rows = el('ul')
    for (const batch of batches) {
      const row = el('li')
      row.append(el('strong', `${producers[batch.producer]} · ${outcomes[batch.outcome]} · ${batch.observations} 条观察`))
      if (batch.channels.length) row.append(el('div', batch.channels.join('、'), 'meta'))
      if (batch.note) row.append(el('div', batch.note))
      rows.append(row)
    }
    day.append(el('summary', `${date} · ${batches.length} 次搜索`), rows)
    return day
  })
  get('days').replaceChildren(...(days.length ? days : [empty('此范围暂无搜索记录。')]))
}

function renderSources(sources) {
  const parent = get('channels')
  if (!sources.length) {
    parent.replaceChildren(empty('来源会随首批公开数据入库。'))
    return
  }
  const table = el('table')
  const header = table.createTHead().insertRow()
  for (const label of ['渠道域名', '搜索批次', '最近搜索', '机会数']) {
    const column = el('th', label)
    column.scope = 'col'
    header.append(column)
  }
  const tbody = table.createTBody()
  for (const source of sources) {
    const row = tbody.insertRow()
    for (const value of [source.host, source.searches, source.last_searched ?? '—', source.opportunities]) {
      row.append(el('td', value))
    }
  }
  const wrap = el('div', undefined, 'table-wrap')
  wrap.append(table)
  parent.replaceChildren(wrap)
}

async function init() {
  const today = todayInShanghai()
  get('today').textContent = `${today} · 北京时间`
  try {
    const response = await fetch('./data.json', { cache: 'no-cache' })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = await response.json()
    if (data.schema_version !== 1) throw new Error('Unexpected schema')
    const stats = statistics(data, today).map(([label, value]) => {
      const group = el('div')
      group.append(el('dt', label), el('dd', value))
      return group
    })
    get('stats').replaceChildren(...stats)
    const last = data.archives[0]?.date
    get('freshness').textContent = last ? `最近入库的搜索日期 ${last}` : '等待第一批公开搜索数据'
    options('pool', pools)
    options('category', categories)
    for (const month of new Set(data.archives.map(batch => batch.date.slice(0, 7)))) {
      get('month').add(new Option(month, month))
    }
    const render = () => {
      const filters = Object.fromEntries(['query', 'view', 'pool', 'category', 'sort'].map(id => [id, get(id).value]))
      const matches = filterOpportunities(data.opportunities, filters, today)
      get('count').textContent = `${matches.length} 条`
      const message = data.opportunities.length ? '没有符合筛选条件的机会。' : '暂无公开机会档案。'
      get('results').replaceChildren(...(matches.length ? matches.map(item => card(item, today)) : [empty(message)]))
    }
    get('filters').addEventListener('input', render)
    get('filters').addEventListener('submit', event => event.preventDefault())
    get('filters').addEventListener('reset', () => setTimeout(render))
    get('month').addEventListener('change', () => renderArchive(data.archives))
    render()
    renderArchive(data.archives)
    renderSources(data.sources)
  } catch (error) {
    get('freshness').textContent = '公开数据读取失败，请刷新重试。'
    console.error(error)
  }
}

void init()
