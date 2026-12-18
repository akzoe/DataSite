import { formValues, type Issue } from './lib/values'
import { parameterIssue, parseObject, type InputField } from './index'
import type { Operation } from '../store/client'
type Values = Record<string, string>
function serialize(fields: InputField[], values: Values) {
  const data: Record<string, unknown> = {}
  for (const field of fields) {
    const raw = values[field.name]?.trim()
    if (!raw) continue
    let value: unknown = ['text', 'string'].includes(field.type) ? values[field.name] : raw
    if (['array', 'object', 'boolean', 'number'].includes(field.type)) {
      try {
        value = JSON.parse(raw)
      } catch {
        /* let the shared validator identify the field */
      }
    }
    data[field.name] = value
  }
  return data
}
export function prepareInput(
  op: Operation,
  spec: { scrape: boolean; fields: InputField[] },
  values: Values,
  json: string | null,
) {
  const input = json === null ? serialize(spec.fields, values) : parseObject(json)
  const value = spec.scrape ? JSON.stringify(input) : values.value?.trim()
  let issue: Issue | undefined =
    spec.scrape && !input
      ? { field: 'value', reason: 'invalid_object' }
      : parameterIssue(op.id, op.product.parameter, value)
  if (!issue && new TextEncoder().encode(JSON.stringify({ value })).length > 8192)
    issue = { field: 'value', reason: 'too_large' }
  return { value, issue }
}

export function toggleDraft(fields: InputField[], values: Values, json: string | null) {
  if (json === null) return { values, json: JSON.stringify(serialize(fields, values), null, 2) }
  const input = parseObject(json)
  if (!input || Object.keys(input).some((k) => !fields.some((f) => f.name === k))) return null
  const restored = formValues(input)
  if (JSON.stringify(serialize(fields, restored)) !== JSON.stringify(input)) return null
  return { values: restored, json: null }
}
