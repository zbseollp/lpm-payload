/**
 * Minimal YAML frontmatter parser for blog .md / .mdx (sync merge from repo files).
 */
export function parseYamlFrontmatter(raw: string): {
  data: Record<string, unknown>
  body: string
} {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  if (!match?.[1] || match[2] === undefined) return { data: {}, body: raw.trim() }

  const data: Record<string, unknown> = {}
  const block = match[1]
  const body = match[2].trim()
  let currentList: string | null = null

  const lines = block.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const listItem = line.match(/^\s+-\s+(.+)$/)
    if (listItem?.[1] && currentList) {
      const arr = (data[currentList] as string[]) ?? []
      arr.push(unquoteYamlScalar(listItem[1]))
      data[currentList] = arr
      continue
    }
    const kv = line.match(/^([\w-]+):\s*(.*)$/)
    if (!kv?.[1]) continue
    const key = kv[1]
    let value = kv[2] ?? ''
    if (value === '') {
      currentList = key
      data[key] = []
      continue
    }
    currentList = null
    if (opensUnclosedQuote(value)) {
      const joined = readMultilineScalar(value, lines, i)
      if (joined) {
        value = joined.value
        i = joined.lastLine
      }
    }
    data[key] = unquoteYamlScalar(value)
  }

  return { data, body }
}

const DOUBLE_QUOTE_ESCAPES: Record<string, string> = {
  '\\': '\\',
  '"': '"',
  '/': '/',
  ' ': ' ',
  n: '\n',
  r: '\r',
  t: '\t',
}

/**
 * Inverse of `quoteYamlScalar`. Without unescaping, every sync escapes the
 * previous escapes again and backslashes double on each publish.
 */
function unquoteYamlScalar(raw: string): string {
  const value = raw.trim()
  const quote = value[0]
  if (value.length < 2 || (quote !== '"' && quote !== "'") || !value.endsWith(quote)) return value

  const inner = value.slice(1, -1)
  if (quote === "'") return inner.replace(/''/g, "'")
  return inner.replace(
    /\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|(.))/g,
    (match, x?: string, u?: string, char?: string) => {
      const hex = x ?? u
      if (hex) return String.fromCharCode(parseInt(hex, 16))
      return DOUBLE_QUOTE_ESCAPES[char ?? ''] ?? match
    },
  )
}

/** True when a value starts with a quote whose closing quote is not on this line. */
function opensUnclosedQuote(raw: string): boolean {
  const value = raw.trim()
  const quote = value[0]
  if (quote !== '"' && quote !== "'") return false
  return value.length < 2 || !endsWithClosingQuote(value, quote)
}

function endsWithClosingQuote(value: string, quote: string): boolean {
  if (!value.endsWith(quote)) return false
  if (quote === "'") return true
  const backslashes = /\\*$/.exec(value.slice(0, -1))?.[0].length ?? 0
  return backslashes % 2 === 0
}

/**
 * Join a quoted scalar spread over several lines, folding like YAML does (line
 * break becomes a space, blank line becomes a newline). Earlier syncs wrote
 * values containing newlines this way.
 */
function readMultilineScalar(
  first: string,
  lines: string[],
  start: number,
): { value: string; lastLine: number } | null {
  let value = first.trim()
  const quote = value[0] ?? '"'
  let blankLines = 0

  for (let i = start + 1; i < lines.length; i++) {
    const part = (lines[i] ?? '').trim()
    if (!part) {
      blankLines += 1
      continue
    }
    value += (blankLines ? '\n'.repeat(blankLines) : ' ') + part
    blankLines = 0
    if (endsWithClosingQuote(part, quote)) return { value, lastLine: i }
  }

  return null
}
