import { buildRequest, callHeaders, callTimeoutSeconds, type Method } from './wire.ts'
export type Language = 'cURL' | 'Python' | 'JavaScript'

function shell(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

export function requestExample(endpoint: string, method: Method, language: Language, value?: string) {
  const { post, params, query } = buildRequest(endpoint, method, value)
  const headers = Object.entries(callHeaders('KEY', 'NONCE', method))
  function literalHeaders(indent: string, key: string, nonce: string) {
    return headers.map(
      ([name, value]) =>
        indent +
        JSON.stringify(name) +
        ': ' +
        (value === 'NONCE'
          ? nonce
          : value === 'Bearer KEY'
            ? '"Bearer " + ' + key
            : JSON.stringify(value)) +
        ',',
    )
  }
  const data = JSON.stringify(params)
  if (language === 'cURL') {
    const command = [
      'curl -sS --max-time ' + callTimeoutSeconds + ' -X ' + method,
      '  ' + shell(endpoint),
      ...Object.entries(callHeaders('$DATASITE_KEY', '$REQUEST_ID', method)).map(
        ([name, v]) => '  -H "' + name + ': ' + v + '"',
      ),
      ...(post
        ? ['  --data-raw ' + shell(data)]
        : query.map(([k, v]) => '  -G --data-urlencode ' + shell(k + '=' + v))),
    ]
    return [
      ': "${DATASITE_KEY:?Set the DATASITE_KEY environment variable first.}"',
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
      ...(query.length > 0 ? ['from urllib.parse import urlencode'] : []),
      '',
      'if not os.getenv("DATASITE_KEY"): sys.exit("Set the DATASITE_KEY environment variable first.")',
      'request_id = os.getenv("DATASITE_REQUEST_ID") or str(uuid.uuid4())',
      'print("Idempotency-Key:", request_id, file=sys.stderr)',
      'url = ' + JSON.stringify(endpoint),
      ...(post || query.length > 0 ? ['params = ' + data] : []),
      ...(query.length > 0 ? ['url += "?" + urlencode(params)'] : []),
      'headers = {',
      ...literalHeaders('    ', 'os.environ["DATASITE_KEY"]', 'request_id'),
      '}',
      'req = Request(url, headers=headers, method="' + method + '")',
      ...(post
        ? ['req.data = json.dumps(params, ensure_ascii=False, separators=(",", ":")).encode()']
        : []),
      'try:',
      '    with urlopen(req, timeout=' + callTimeoutSeconds + ') as response:',
      '        result = json.load(response)',
      'except HTTPError as exc:',
      '    result = json.load(exc)',
      'print(json.dumps(result, ensure_ascii=False, indent=2))',
      'if "error" in result: sys.exit(1)',
    ].join('\n')
  return [
    'async function main() {',
    '  const key = process.env.DATASITE_KEY',
    '  if (!key) throw new Error("Set the DATASITE_KEY environment variable first.")',
    '  const id = process.env.DATASITE_REQUEST_ID || crypto.randomUUID()',
    '  console.error("Idempotency-Key:", id)',
    '  const url = new URL(' + JSON.stringify(endpoint) + ')',
    ...query.map(
      ([k, v]) => '  url.searchParams.set(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + ')',
    ),
    '  const response = await fetch(url, {',
    '    method: "' + method + '",',
    '    headers: {',
    ...literalHeaders('      ', 'key', 'id'),
    '    },',
    ...(post ? ['    body: JSON.stringify(' + data + '),'] : []),
    '    signal: AbortSignal.timeout(' + callTimeoutSeconds * 1000 + ')',
    '  })',
    '  console.log(JSON.stringify(await response.json(), null, 2))',
    '  if (!response.ok) process.exitCode = 1',
    '}',
    'main().catch(err => { console.error(err.message); process.exitCode = 1 })',
  ].join('\n')
}
