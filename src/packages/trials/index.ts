import { parseOperation } from '../catalog/operation.ts'
export const sponsorship = { total: 1000, perAccount: 10, points: 1 } as const

const tools: Record<string, string> = {
  geo: '输入两位大写地区代码，查看当地热门搜索趋势。',
  fid: '输入 Google 地点标识符 fid，查询该地点的评论。',
  query: '用自然语言描述查询条件，匹配一条记录。此功能需额外开通 Beta 权限。',
  q: '输入关键词，获取搜索结果。',
}

export function describeItem(id: string, name: string, parameter: string | null) {
  if (!parseOperation(id).scraper)
    return {
      title: name,
      description: tools[parameter ?? ''] ?? '按接口要求输入参数。',
      source: 'DataSite · 搜索与网页',
    }
  const { mode, domain } = parseOperation(id)
  const method =
    mode === 'collect_by_url'
      ? '按网址采集'
      : '按条件发现 · ' + mode.replace('discover_by_', '').replaceAll('_', ' ')
  return {
    title: name.split(' · ')[0] + ' · ' + method,
    description: '从 ' + domain + ' 采集结构化数据。',
    source: 'DataSite · 采集器',
  }
}
