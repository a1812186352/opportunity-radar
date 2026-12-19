import { categories, editorialArchiveReasons, effectiveStatus, isArchived, filterOpportunities, payTypes, pools, personalStatuses, readPersonalProgress, reviewReasons, savePersonalProgress, statistics, statuses, todayInShanghai } from './model.js'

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

function progressControl(item, progress, onProgress) {
  const label = el('label', '我的进度')
  const select = el('select')
  select.dataset.opportunityId = item.id
  select.setAttribute('aria-label', `${item.title} 的我的进度`)
  select.add(new Option('未标记', ''))
  for (const [key, value] of Object.entries(personalStatuses)) select.add(new Option(value, key))
  select.value = progress[item.id] ?? ''
  select.addEventListener('change', () => onProgress(item.id, select))
  label.append(select)
  return label
}

function card(item, today, progress, onProgress, reviewView) {
  const article = el('article', undefined, 'entry')
  article.id = `opportunity-${item.id}`
  const heading = el('div', undefined, 'entry-header')
  heading.append(el('h3', item.title), el('span', statuses[effectiveStatus(item, today)], 'badge'))
  if (Object.hasOwn(editorialArchiveReasons, item.editorial_archive)) {
    heading.append(el('span', '编辑归档', 'badge'))
  }
  const reasons = reviewReasons(item, today)
  if (reasons.length) heading.append(el('span', '待复核', 'badge review'))
  const pay = item.pay ? `${payTypes[item.pay.type]} · ${item.pay.terms}` : '报酬待确认'
  const deadline = item.deadline ? `截止 ${item.deadline}` : '截止日未公布'
  article.append(heading, el('p', [pools[item.pool], categories[item.category], item.region].join(' / '), 'meta'),
    el('p', item.summary), el('p', `${pay} ｜ ${deadline}`),
    el('p', `首次发现 ${dateTime.format(new Date(item.first_seen))} · 最近核验 ${dateTime.format(new Date(item.checked_at))}`, 'meta'),
  )
  const actions = el('div', undefined, 'entry-actions')
  actions.append(original(item.url, reviewView ? '打开原公告复核' : '查看原始公告'), progressControl(item, progress, onProgress))
  article.append(actions)
  if (Object.hasOwn(editorialArchiveReasons, item.editorial_archive)) {
    article.append(el('p', `归档原因：${editorialArchiveReasons[item.editorial_archive]}`, 'meta'))
  }
  if (reviewView && reasons.length) {
    const checklist = el('div', undefined, 'review-checklist')
    checklist.append(el('p', `复核原因：${reasons.join('、')}`, 'meta'),
      el('p', '打开原公告，核对是否仍开放、截止日期、参与资格和实际报酬。公开状态以最新入库的核验记录为准。', 'meta'))
    article.append(checklist)
  }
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

function renderPersonal(items, today, progress, onProgress) {
  const rows = items.filter(item => progress[item.id]).map(item => {
    const row = el('article', undefined, 'entry')
    const heading = el('div', undefined, 'entry-header')
    heading.append(el('h3', item.title), el('span', `公开状态：${statuses[effectiveStatus(item, today)]}`, 'badge'))
    const actions = el('div', undefined, 'entry-actions')
    actions.append(progressControl(item, progress, onProgress), original(item.url))
    row.append(heading, actions)
    return row
  })
  get('personal-results').replaceChildren(...(rows.length ? rows : [empty('还没有标记。可在上面的机会卡中选择进度。')]))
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
    let storage
    try { storage = window.localStorage } catch { /* 浏览器阻止本地存储 */ }
    const progress = readPersonalProgress(storage)
    let render
    const onProgress = (id, select) => {
      const feedback = get('personal-status')
      const value = select.value
      if (!savePersonalProgress(storage, progress, id, value)) {
        select.value = progress[id] ?? ''
        feedback.textContent = '未保存：当前浏览器无法写入本地存储。'
        return
      }
      // Keep the current control and keyboard focus in place while syncing its duplicate.
      for (const control of document.querySelectorAll('.entry-actions select')) {
        if (control !== select && control.dataset.opportunityId === id) control.value = value
      }
      const fromPersonal = get('personal-results').contains(select)
      if (!fromPersonal || !value) {
        renderPersonal(data.opportunities, today, progress, onProgress)
        if (fromPersonal) {
          get('personal-title').setAttribute('tabindex', '-1')
          get('personal-title').focus()
        }
      }
      feedback.textContent = value ? `已在此浏览器保存：${personalStatuses[value]}` : '已清除这条个人进度。'
    }
    const quickViews = [...document.querySelectorAll('.quick-views [data-view]')]
    for (const button of quickViews) {
      button.disabled = false
      button.addEventListener('click', () => {
        get('view').value = button.dataset.view
        render()
      })
    }
    render = () => {
      const filters = Object.fromEntries(['query', 'view', 'pool', 'category', 'sort'].map(id => [id, get(id).value]))
      const matches = filterOpportunities(data.opportunities, filters, today)
      for (const button of quickViews) button.setAttribute('aria-pressed', String(button.dataset.view === filters.view))
      get('count').textContent = `${matches.length} 条`
      const message = data.opportunities.length ? '没有符合筛选条件的机会。' : '暂无公开机会档案。'
      get('results').replaceChildren(...(matches.length ? matches.map(item => card(item, today, progress, onProgress, filters.view === 'review')) : [empty(message)]))
    }
    get('filters').addEventListener('input', render)
    get('filters').addEventListener('submit', event => event.preventDefault())
    get('filters').addEventListener('reset', () => setTimeout(render))
    get('month').addEventListener('change', () => renderArchive(data.archives))
    render()
    renderPersonal(data.opportunities, today, progress, onProgress)
    renderArchive(data.archives)
    renderSources(data.sources)
    function showLinkedOpportunity() {
      const hash = window.location.hash
      if (!/^#opportunity-[a-z0-9-]{1,80}$/.test(hash)) return
      const id = hash.slice(1)
      const target = data.opportunities.find(item => `opportunity-${item.id}` === id)
      if (!target) return
      if (!get(id)) {
        get('filters').reset()
        if (isArchived(target, today)) get('view').value = 'archive'
        render()
      }
      requestAnimationFrame(() => get(id)?.scrollIntoView({ block: 'start' }))
    }
    window.addEventListener('hashchange', showLinkedOpportunity)
    showLinkedOpportunity()
  } catch (error) {
    get('freshness').textContent = '公开数据读取失败，请刷新重试。'
    get('personal-results').replaceChildren(empty('公开机会暂时无法读取。浏览器里的个人进度没有被删除。'))
    console.error(error)
  }
}

void init()
