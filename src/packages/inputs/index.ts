import { parseOperation } from '../catalog/operation.ts'
import registry from '../../../shared/inputs.json' with { type: 'json' }

export type InputField = { name: string; type: string; required: boolean }
type Input = Record<string, unknown>
export type Issue = { field: string; reason: string }

export function scraperFields(id: string): InputField[] {
  const index = (registry.routes as Record<string, number>)[id]
  if (index !== undefined) return registry.groups[index]
  // Manually registered sources outside the released directory use the original wire contract.
  const mode = parseOperation(id).mode
  if (mode === 'collect_by_url') return [{ name: 'url', type: 'url', required: true }]
  if (mode === 'discover_by_keyword') return [{ name: 'keyword', type: 'text', required: true }]
  return []
}

export function parseObject(value: string): Input | undefined {
  try {
    const input = JSON.parse(value)
    if (input && typeof input === 'object' && !Array.isArray(input)) return input
  } catch {
    // The caller returns the same safe field error for an array, a scalar or malformed JSON.
  }
}

function isUrl(value: unknown, domain: string) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value.trim()) || /[\\\r\n]/.test(value))
    return false
  const u = URL.parse(value)
  return (
    u &&
    !u.port &&
    !u.username &&
    !u.password &&
    (u.hostname === domain || u.hostname.endsWith('.' + domain))
  )
}

function checkNested(input: unknown, domain: string, depth = 0, urlField = false): string | undefined {
  if (depth > 6) return 'invalid_json'
  if (input && typeof input === 'object') {
    for (const [name, value] of Object.entries(input)) {
      if (
        /^(?:__proto__|constructor|prototype|deliver|notify|webhook|headers?|cookies?|auth|password|token|proxy|limit_per_input|dataset_id)$/i.test(
          name,
        )
      )
        return 'unsupported_field'
      const issue = checkNested(value, domain, depth + 1, urlField || /(^|_)url$/i.test(name))
      if (issue) return issue
    }
  } else if (urlField || (typeof input === 'string' && /:\/\/|^\/\//.test(input))) {
    if (!isUrl(input, domain)) return 'invalid_url'
  }
}

function typeError(type: string, value: unknown, domain: string) {
  switch (type) {
    case 'url':
      return isUrl(value, domain) ? null : 'invalid_url'
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? null : 'invalid_number'
    case 'boolean':
      return typeof value === 'boolean' ? null : 'invalid_boolean'
    case 'array':
      return Array.isArray(value) ? null : 'invalid_array'
    case 'object':
      return value && typeof value === 'object' && !Array.isArray(value) ? null : 'invalid_object'
    case 'date': {
      if (
        typeof value !== 'string' ||
        !/^\d{4}-\d\d-\d\d(?:T.*)?$/.test(value) ||
        !Number.isFinite(Date.parse(value))
      )
        return 'invalid_date'
      const date = new Date(value.slice(0, 10))
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value.slice(0, 10)
        ? null
        : 'invalid_date'
    }
    default:
      return typeof value === 'string' ? null : 'invalid_text'
  }
}

export function scraperIssue(id: string, input: Input | undefined): Issue | undefined {
  if (!input) return { field: 'value', reason: 'invalid_object' }
  const domain = parseOperation(id).domain
  const fields = scraperFields(id)
  for (const { name, type, required } of fields) {
    const value = input[name]
    if (value == null || (typeof value === 'string' && !value.trim())) {
      if (required) return { field: name, reason: 'required' }
      if (value === undefined) continue
    }
    const reason = typeError(type, value, domain)
    if (reason) return { field: name, reason }
  }
  if (
    !Object.keys(input).length ||
    (fields.length &&
      !fields.some(({ name }) => Object.hasOwn(input, name) && String(input[name] ?? '').trim()))
  )
    return { field: 'value', reason: 'required' }
  const nested = checkNested(input, domain)
  if (nested) return { field: 'value', reason: nested }
}

export function parameterIssue(
  id: string | null | undefined,
  parameter: string | null,
  value?: string,
): Issue | undefined {
  if (!parameter) return value === undefined ? undefined : { field: 'value', reason: 'unexpected' }
  if (!value?.trim()) return { field: 'value', reason: 'required' }
  if (/[\u0000-\u001f\u007f]/.test(value)) return { field: 'value', reason: 'invalid_text' }
  if (value.length > (id && parseOperation(id).scraper ? 4096 : id ? 512 : 80))
    return { field: 'value', reason: 'too_long' }
  if (id && parseOperation(id).scraper) return scraperIssue(id, parseObject(value))
  if (id === 'trends' && !/^[A-Z]{2}$/.test(value)) return { field: 'value', reason: 'invalid_geo' }
  if (id === 'maps' && /^\.{1,2}$/.test(value)) return { field: 'value', reason: 'invalid_text' }
}
