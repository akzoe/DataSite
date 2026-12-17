import assert from 'node:assert/strict'
import { parseOperation } from './operation.ts'
import { readFileSync, writeFileSync, renameSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
export function compileCatalog(directory, records) {
  assert.ok(directory.length)
  assert.equal(new Set(directory.map((r) => r.id)).size, directory.length)
  assert.equal(new Set(records.map((r) => r.id)).size, records.length)
  for (const { id, name } of directory) assert.ok(id && id !== 'web' && name.trim())
  const sources = new Map(records.map((r) => [r.id, r]))
  const inputs = new Map()
  const outputs = new Map()
  const routes = {}
  const docs = {}
  function intern(map, value) {
    const key = JSON.stringify(value)
    if (!map.has(key)) map.set(key, map.size)
    return map.get(key)
  }

  function safeUrl(raw, domain) {
    if (typeof raw !== 'string' || !raw.startsWith('https://')) return
    const url = URL.parse(raw)
    if (
      !url ||
      url.username ||
      url.password ||
      url.port ||
      url.hash ||
      (url.hostname !== domain && !url.hostname.endsWith('.' + domain))
    )
      return
    for (const k of [...url.searchParams.keys()]) {
      if (
        !/^(q|s|i|keyword|page|type|query|v|id|category|search|k|node|seller|me|list|p|brand|store|product_id|shop|lang)$/i.test(
          k,
        )
      )
        url.searchParams.delete(k)
    }
    if (
      url.href.length > 300 ||
      /bright[ _-]*data|access.token|session|password|secret|%40|%0[ad]|\/login\b|\/auth\b|\/account\b|\/checkout\b/i.test(
        url.href,
      )
    )
      return
    return url.href
  }

  // Examples use only bounded, public inputs. Missing samples stay blank until the developer supplies one.
  function sample(source, spec, fields, mode) {
    const result = {}
    const domain = source.domain
    const required = fields.filter((f) => f.required)
    const rows = spec.sample_input
    if (!required.length && fields.some((f) => f.name === 'location')) result.location = 'London'
    for (const f of required) {
      const values = rows.map((row) => row[f.name])
      let v
      if (f.type === 'url') {
        if (f.name === 'url' && mode === 'collect_by_url') values.push(spec.sample_output.url)
        v = values.map((value) => safeUrl(value, domain)).find(Boolean)
      } else if (f.type === 'boolean') v = false
      else if (f.type === 'number') v = /^(children|infants)$/.test(f.name) ? 0 : 1
      else if (f.name === 'domain')
        v = values.some((s) => s?.startsWith('https:')) ? 'https://www.' + domain : domain
      else if (f.type !== 'date') {
        if (f.name === 'package_name') v = domain === 'pypi.org' ? 'requests' : 'react'
        else if (f.name === 'user_name') v = 'github'
        else if (f.name === 'prompt') v = 'List three museums in London'
        else if (f.name === 'keyword' || f.name === 'keywords') v = 'coffee'
        else if (f.name === 'upc') v = '042206270016'
        else
          v = values
            .find(
              (s) =>
                typeof s === 'string' &&
                s.length < 80 &&
                s.trim() &&
                !/https?:|\/\/|@|[<>\r\n]|bright[ _-]*data|password|token|secret|cookie/i.test(s),
            )
            ?.trim()
      }
      if (v !== undefined) result[f.name] = v
    }
    return result
  }

  for (const item of directory) {
    if (!parseOperation(item.id).scraper) continue
    const { kind, code, mode, domain } = parseOperation(item.id)
    const source = sources.get(code)
    assert.equal(source?.domain, domain, item.id)
    const spec = source.scrapers[mode]
    assert.ok(spec && !Object.hasOwn(routes, item.id), item.id)
    const fields = spec.input_schema.map(({ name, type, required }) => {
      assert.ok(typeof name === 'string' && name && typeof required === 'boolean')
      assert.match(type, /^(url|text|string|number|date|boolean|country|object|array)$/)
      if (/(^|_)url$/i.test(name)) type = 'url'
      // These operations have a single selection criterion marked optional by the directory.
      if (
        (mode === 'collect_by_url' && name === 'url') ||
        (mode === 'discover_by_upc' && name === 'upc') ||
        (mode === 'discover_by_sku' && name === 'sku') ||
        spec.input_schema.length === 1
      )
        required = true
      return { name, type, required }
    })
    assert.equal(new Set(fields.map((f) => f.name)).size, fields.length)
    const output = spec.output_fields.map(({ name, type }) => [name, type])
    assert.ok(output.length)
    routes[item.id] = intern(inputs, fields)
    docs[item.id] = [intern(outputs, output), sample(source, spec, fields, mode)]
  }
  function encode(groups, index) {
    const lines = Object.entries(index).map(
      ([key, value]) => JSON.stringify(key) + ':' + JSON.stringify(value),
    )
    const content =
      '{"groups":[\n' +
      [...groups.keys()].join(',\n') +
      '\n],"routes":{\n' +
      lines.join(',\n') +
      '\n}}\n'
    assert.doesNotMatch(content, /bright[ _-]*data|web unlocker/i)
    return content
  }

  const entries = directory.map(({ id, name, parameter }) => JSON.stringify({ id, name, parameter }))
  return {
    'public/directory.json': '[\n' + entries.join(',\n') + '\n]\n',
    'shared/inputs.json': encode(inputs, routes),
    'src/lib/output-fields.json': encode(outputs, docs),
  }
}
export function writeCatalog(directory, records, root = '.') {
  const next = compileCatalog(directory, records)
  const temp = join(root, 'tmp')
  mkdirSync(temp, { recursive: true })
  const stage = mkdtempSync(join(temp, 'catalog-'))
  const pending = [],
    saved = []
  try {
    for (const [file, text] of Object.entries(next)) {
      const path = join(root, file)
      const old = readFileSync(path, 'utf8')
      if (old === text) continue
      const tmp = join(stage, file.split('/').at(-1))
      writeFileSync(tmp, text)
      pending.push({ path, tmp, old })
    }
    for (const entry of pending) {
      renameSync(entry.tmp, entry.path)
      saved.push(entry)
    }
    return { operations: directory.length, changed: saved.length }
  } catch (e) {
    for (const { path, old } of saved.reverse()) writeFileSync(path, old)
    throw e
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
