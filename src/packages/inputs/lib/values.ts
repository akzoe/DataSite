export function formValues(obj: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]),
  ) as Record<string, string>
}

export type Issue = { field: string; reason: string }
