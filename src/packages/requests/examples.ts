import { buildRequest } from './wire.ts'
export type Language = 'cURL' | 'Python' | 'JavaScript'
export type Method = 'POST' | 'GET'

function shell(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

export function requestExample(endpoint: string, method: Method, language: Language, value?: string) {
  const { post, params } = buildRequest(endpoint, method, value)
  const data = JSON.stringify(params)
  if (language === 'cURL') {
    const command = [
      'curl -sS --max-time 110 -X ' + method,
      '  ' + shell(endpoint),
      '  -H "Authorization: Bearer $DATASITE_KEY"',
      '  -H "Idempotency-Key: $REQUEST_ID"',
      ...(post
        ? ['  -H "Content-Type: application/json"', '  --data-raw ' + shell(data)]
        : value === undefined
          ? []
          : ['  -G --data-urlencode ' + shell('value=' + value)]),
    ]
    return [
      ': "${DATASITE_KEY:?Set DATASITE_KEY}"',
      'REQUEST_ID="${DATASITE_REQUEST_ID:-}"',
      'if [ -z "$REQUEST_ID" ]; then',
      '  REQUEST_ID=$(uuidgen 2>/dev/null ||',
      '    cat /proc/sys/kernel/random/uuid)',
      'fi',
      'echo "Idempotency-Key: $REQUEST_ID" >&2',
      command.join(' \\\n'),
    ].join('\n')
  }
  if (language === 'Python')
    return [
      'import json, os, sys, uuid',
      'from urllib.request import Request, urlopen',
      'from urllib.error import HTTPError',
      ...(!post && value !== undefined ? ['from urllib.parse import urlencode'] : []),
      '',
      'request_id = os.getenv("DATASITE_REQUEST_ID") or str(uuid.uuid4())',
      'print("Idempotency-Key:", request_id, file=sys.stderr)',
      'url = ' + JSON.stringify(endpoint),
      ...(post || value !== undefined ? ['params = ' + data] : []),
      ...(!post && value !== undefined ? ['url += "?" + urlencode(params)'] : []),
      'headers = {',
      '    "Authorization": "Bearer " + os.environ["DATASITE_KEY"],',
      '    "Idempotency-Key": request_id,',
      ...(post ? ['    "Content-Type": "application/json",'] : []),
      '}',
      'req = Request(url, headers=headers, method="' + method + '")',
      ...(post
        ? ['req.data = json.dumps(params, ensure_ascii=False, separators=(",", ":")).encode()']
        : []),
      'try:',
      '    with urlopen(req, timeout=110) as response:',
      '        result = json.load(response)',
      'except HTTPError as exc:',
      '    result = json.load(exc)',
      'print(json.dumps(result, ensure_ascii=False, indent=2))',
      'if "error" in result: sys.exit(1)',
    ].join('\n')
  return [
    'async function main() {',
    '  const key = process.env.DATASITE_KEY',
    '  if (!key) throw new Error("Set DATASITE_KEY")',
    '  const id = process.env.DATASITE_REQUEST_ID || crypto.randomUUID()',
    '  console.error("Idempotency-Key:", id)',
    '  const url = new URL(' + JSON.stringify(endpoint) + ')',
    ...(!post && value !== undefined
      ? ['  url.searchParams.set("value", ' + JSON.stringify(value) + ')']
      : []),
    '  const response = await fetch(url, {',
    '    method: "' + method + '",',
    '    headers: {',
    '      "Authorization": "Bearer " + key,',
    '      "Idempotency-Key": id,',
    ...(post ? ['      "Content-Type": "application/json",'] : []),
    '    },',
    ...(post ? ['    body: JSON.stringify(' + data + '),'] : []),
    '    signal: AbortSignal.timeout(110000)',
    '  })',
    '  console.log(JSON.stringify(await response.json(), null, 2))',
    '  if (!response.ok) process.exitCode = 1',
    '}',
    'main().catch(err => { console.error(err.message); process.exitCode = 1 })',
  ].join('\n')
}
