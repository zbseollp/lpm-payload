import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { lexicalToMarkdown } from '../lexical.ts'
import { sanitizeMarkdownForAstro } from './sanitizeMarkdownForAstro.ts'
import { sanitizeMarkdownForMdx } from './sanitizeMarkdownForMdx.ts'

const text = (value: string) => ({ type: 'text', text: value, format: 0 })
const linebreak = { type: 'linebreak' }
const paragraph = (...children: object[]) => ({ type: 'paragraph', children })
const doc = (...children: object[]) => ({ root: { type: 'root', children } })

const sanitizers = { md: sanitizeMarkdownForAstro, mdx: sanitizeMarkdownForMdx }

for (const [extension, sanitize] of Object.entries(sanitizers)) {
  describe(`hard line breaks (${extension})`, () => {
    it('keeps Lexical linebreak nodes', () => {
      const markdown = lexicalToMarkdown(
        doc(paragraph(text('Coolsingel 13'), linebreak, text('2020 AB Rotterdam'))),
      )
      assert.equal(sanitize(markdown), 'Coolsingel 13  \n2020 AB Rotterdam\n')
    })

    // Imported posts hold the whole Markdown body in a single text node.
    it('keeps trailing double spaces inside imported Markdown', () => {
      const markdown = lexicalToMarkdown(
        doc(paragraph(text('_Straatnaam 12_  \r\n_2020 BA Rotterdam_\n\n- punt  \nvervolg'))),
      )
      assert.equal(
        sanitize(markdown),
        '_Straatnaam 12_  \n_2020 BA Rotterdam_\n\n- punt  \nvervolg\n',
      )
    })

    it('normalizes a longer run to two spaces and is stable on a second pass', () => {
      const once = sanitize('een     \ntwee\n')
      assert.equal(once, 'een  \ntwee\n')
      assert.equal(sanitize(once), once)
    })

    it('still trims trailing whitespace that cannot form a break', () => {
      const input = '## Kop  \ntekst \nregel  \n\nlaatste  \n'
      assert.equal(sanitize(input), '## Kop\ntekst\nregel\n\nlaatste\n')
    })

    it('leaves fenced code untouched', () => {
      const input = '```\n  const a = "\\"x\\""   \n\treturn a\n```\n'
      assert.equal(sanitize(input), input)
    })
  })
}
