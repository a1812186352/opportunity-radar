export const pools = { cash: '现金流', prize: '奖金', asset: '长期资产' }
export const categories = {
  writing: '写作与约稿', testing: '产品测试', research: '用户研究', software: '软件与网页',
  games: '游戏', data: '数据与 AI', creative: '创意与设计', local: '本地任务', other: '其他',
}
export const statuses = { open: '可参与', uncertain: '待确认', closed: '已关闭', expired: '已过截止日' }
export const editorialArchiveReasons = Object.freeze({
  eligibility: '资格范围与雷达关注对象不符',
  advance_purchase: '需先自行消费',
  synchronous_coordination: '需多方询价或持续沟通',
})

export const payTypes = { fixed: '约定报酬', editorial: '录用稿费', prize: '竞争性奖金', grant: '资助', sales: '潜在销售收入' }

export function todayInShanghai(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Shanghai',
  }).formatToParts(now)
  const part = type => parts.find(entry => entry.type === type).value
  return [part('year'), part('month'), part('day')].join('-')
}

export function effectiveStatus(item, today) {
  if (item.status === 'closed') return 'closed'
  if (item.deadline && item.deadline < today) return 'expired'
  return item.status
}

export const personalStatuses = Object.freeze({
  tracking: '在关注', draft: '稿件完成 · 待投稿', submitted: '已投稿 · 等结果',
  successful: '已通过 · 待后续', finished: '已结束',
})

const personalKey = 'opportunity-radar:personal-status:v1'
const validProgress = value => Object.hasOwn(personalStatuses, value)
const validId = id => typeof id === 'string' && /^[a-z0-9-]{1,80}$/.test(id)

export function readPersonalProgress(storage) {
  try {
    const data = JSON.parse(storage.getItem(personalKey) ?? '{}')
    if (!data || typeof data !== 'object' || Array.isArray(data)) return Object.create(null)
    return Object.assign(Object.create(null), Object.fromEntries(
      Object.entries(data).filter(([id, value]) => validId(id) && validProgress(value)),
    ))
  } catch {
    return Object.create(null)
  }
}

export function savePersonalProgress(storage, progress, id, value) {
  if (!validId(id) || (value !== '' && !validProgress(value))) return false
  const next = { ...progress }
  if (value) next[id] = value
  else delete next[id]
  try {
    storage.setItem(personalKey, JSON.stringify(next))
  } catch {
    return false
  }
  if (value) progress[id] = value
  else delete progress[id]
  return true
}

export function isArchived(item, today) {
  return Object.hasOwn(editorialArchiveReasons, item.editorial_archive) ||
    ['closed', 'expired'].includes(effectiveStatus(item, today))
}

export function reviewReasons(item, today) {
  const status = effectiveStatus(item, today)
  if (isArchived(item, today)) return []
  const reasons = []
  if (status === 'uncertain') reasons.push('资格或报酬待确认')
  const checked = new Date(item.checked_at)
  if (Number.isFinite(checked.getTime())) {
    const age = (Date.parse(today) - Date.parse(todayInShanghai(checked))) / 86_400_000
    if (age >= 7) reasons.push('距上次核验已满 7 天')
  }
  return reasons
}

export function filterOpportunities(items, filters, today) {
  const terms = filters.query.normalize('NFKC').toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const matches = items.filter(item => {
    const status = effectiveStatus(item, today)
    const view = isArchived(item, today) ? 'archive' : status
    const searchable = [item.title, item.summary, item.region, item.url,
      categories[item.category], pools[item.pool], item.pay?.terms].join(' ').normalize('NFKC').toLocaleLowerCase()
    return ((filters.view === 'all' && view !== 'archive') || view === filters.view || (filters.view === 'review' && reviewReasons(item, today).length > 0)) &&
      (!filters.pool || item.pool === filters.pool) &&
      (!filters.category || item.category === filters.category) &&
      terms.every(term => searchable.includes(term))
  })
  return matches.sort((a, b) => {
    const deadlineOrder = filters.sort === 'deadline'
      ? (a.deadline ?? '9999-12-31').localeCompare(b.deadline ?? '9999-12-31')
      : 0
    return deadlineOrder || b.checked_at.localeCompare(a.checked_at) || a.id.localeCompare(b.id)
  })
}

export function statistics(data, today) {
  return [
    ['当前机会', data.opportunities.filter(item => !isArchived(item, today)).length],
    ['当前可参与', data.opportunities.filter(item => !isArchived(item, today) && effectiveStatus(item, today) === 'open').length],
    ['搜索天数', new Set(data.archives.map(batch => batch.date)).size],
    ['来源渠道', data.sources.length],
  ]
}
