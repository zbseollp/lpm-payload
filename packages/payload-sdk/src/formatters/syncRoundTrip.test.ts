import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it, mock } from 'node:test'

import { syncTenantContent } from '../sync.ts'
import { parseYamlFrontmatter } from './parseFrontmatter.ts'
import { quoteYamlScalar } from './yamlQuote.ts'

const tricky = [
  'Jullie "echt iets" moeten doen',
  'C:\\temp\\nieuw',
  'al aanwezig: \\"citaat\\"',
  'eindigt op een backslash \\',
  'regel een\nregel twee',
  '"begint en eindigt met quotes"',
  "met 'enkele' quotes",
]

const body = [
  'Hij zei "hallo"  ',
  'en een pad C:\\temp',
  '',
  '```js',
  'const a = "say \\"hi\\""  ',
  '```',
].join('\n')

function mockPayload(post: Record<string, unknown>): void {
  mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const docs = String(input).includes('/api/tenants')
      ? [{ id: '1', slug: 'demo', name: 'demo.nl', domain: 'demo.nl' }]
      : [post]
    return new Response(JSON.stringify({ docs, totalDocs: docs.length, totalPages: 1 }))
  })
}

describe('frontmatter quoting', () => {
  it('parses back exactly what quoteYamlScalar wrote', () => {
    for (const value of tricky) {
      const { data } = parseYamlFrontmatter(`---\nk: ${quoteYamlScalar(value)}\n---\n\nx\n`)
      assert.equal(data.k, value)
    }
  })

  it('round-trips list items', () => {
    const raw = `---\ntags:\n${tricky.map((v) => `  - ${quoteYamlScalar(v)}`).join('\n')}\n---\n\nx\n`
    assert.deepEqual(parseYamlFrontmatter(raw).data.tags, tricky)
  })

  it('reads hand-written and multi-line scalars', () => {
    const { data } = parseYamlFrontmatter(
      [
        '---',
        "single: 'it''s'",
        'unquoted: Hij zei "ja"',
        'sloppy: "Zeg "hallo" maar"',
        'multi: "regel een',
        'regel \\"twee\\""',
        'next: ok',
        '---',
        '',
        'x',
        '',
      ].join('\n'),
    )
    assert.deepEqual(data, {
      single: "it's",
      unquoted: 'Hij zei "ja"',
      sloppy: 'Zeg "hallo" maar',
      multi: 'regel een regel "twee"',
      next: 'ok',
    })
  })
})

describe('syncTenantContent run repeatedly', () => {
  it('writes the same file every time', async (t) => {
    const siteRoot = await mkdtemp(path.join(tmpdir(), 'sync-'))
    t.after(async () => {
      mock.restoreAll()
      await rm(siteRoot, { recursive: true, force: true })
    })
    t.mock.method(console, 'log', () => {})

    const blogDir = path.join(siteRoot, 'src/content/blog')
    await mkdir(blogDir, { recursive: true })
    // Values that only exist in the repo are the ones that used to accumulate.
    await writeFile(
      path.join(blogDir, 'post.md'),
      `---\nexcerpt: ${quoteYamlScalar(tricky[0]!)}\ncustom: ${quoteYamlScalar(tricky[2]!)}\n---\n\noud\n`,
    )

    mockPayload({
      id: '9',
      slug: 'post',
      title: tricky[1],
      description: tricky[4],
      pubDate: '2026-11-02T00:00:00.000Z',
      content: {
        root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text: body }] }] },
      },
    })

    const run = async () => {
      await syncTenantContent({ url: 'https://payload.invalid', tenantSlug: 'demo', siteRoot })
      return readFile(path.join(blogDir, 'post.md'), 'utf8')
    }
    const first = await run()
    assert.equal(await run(), first)
    assert.equal(await run(), first)

    const parsed = parseYamlFrontmatter(first)
    assert.equal(parsed.data.title, tricky[1])
    assert.equal(parsed.data.excerpt, tricky[0])
    assert.equal(parsed.data.custom, tricky[2])
    assert.equal(parsed.data.metaDescription, tricky[4])
    assert.equal(parsed.body, body)
  })
})
