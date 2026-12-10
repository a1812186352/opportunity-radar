export const pools = { cash: '现金流', prize: '奖金', asset: '长期资产' }
export const categories = {
  writing: '写作与约稿', testing: '产品测试', research: '用户研究', software: '软件与网页',
  games: '游戏', data: '数据与 AI', creative: '创意与设计', local: '本地任务', other: '其他',
}
export const statuses = { open: '可参与', uncertain: '待确认', closed: '已关闭', expired: '已过截止日' }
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

export function filterOpportunities(items, filters, today) {
  const terms = filters.query.normalize('NFKC').toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const matches = items.filter(item => {
    const status = effectiveStatus(item, today)
    const view = ['closed', 'expired'].includes(status) ? 'archive' : status
    const searchable = [item.title, item.summary, item.region, item.url,
      categories[item.category], pools[item.pool], item.pay?.terms].join(' ').normalize('NFKC').toLocaleLowerCase()
    return (filters.view === 'all' || view === filters.view) &&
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
    ['档案总数', data.opportunities.length],
    ['当前可参与', data.opportunities.filter(item => effectiveStatus(item, today) === 'open').length],
    ['搜索天数', new Set(data.archives.map(batch => batch.date)).size],
    ['来源渠道', data.sources.length],
  ]
}
