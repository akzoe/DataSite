import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'

const root = process.argv[2] ?? '.cloudflare/output/v1/workers/default/assets/assets'
const files = readdirSync(root)
const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
const sum = (values) => values.reduce((a, b) => a + b, 0)
function size(path) {
  const data = readFileSync(path)
  return { bytes: data.length, gzip: execFileSync('gzip', ['-nc'], { input: data }).length }
}
function measure(path) {
  const text = readFileSync(path, 'utf8')
  const routes = Object.keys(JSON.parse(text).routes).length
  const times = Array.from({ length: 51 }, () => {
    const start = performance.now()
    JSON.parse(text)
    return performance.now() - start
  })
  return { ...size(path), routes, parseMs: +median(times).toFixed(4) }
}

const original = measure('src/lib/output-fields.json')
const parts = files.filter((f) => /^output-fields-.*\.json$/.test(f)).map((f) => measure(root + '/' + f))
const pages = parts.flatMap((part) => Array(part.routes).fill(part))
const js = files.filter((f) => f.endsWith('.js')).map((f) => size(root + '/' + f))
const total = (rows) => ({ bytes: sum(rows.map((r) => r.bytes)), gzip: sum(rows.map((r) => r.gzip)) })
const sizes = parts.map((p) => p.gzip).sort((a, b) => b - a)
console.log({
  node: process.version,
  original,
  routes: pages.length,
  requestsForAll: parts.length,
  medianPage: {
    bytes: median(pages.map((p) => p.bytes)),
    gzip: median(pages.map((p) => p.gzip)),
    parseMs: median(pages.map((p) => p.parseMs)),
  },
  largestGzip: sizes[0],
  worstCaseCheaperThrough: sizes.filter((_, i) => sum(sizes.slice(0, i + 1)) < original.gzip).length,
  allFields: total(parts),
  allClientJs: total(js),
})
