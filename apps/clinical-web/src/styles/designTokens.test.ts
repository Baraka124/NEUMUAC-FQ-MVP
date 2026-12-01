import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..')
const tokens = readFileSync(join(SRC, 'design-tokens.css'), 'utf8')
const [lightBlock, midnightBlock] = tokens.split('html:has(')
const names = (css: string) => new Set([...css.matchAll(/(--nfq-[\w-]+)\s*:/g)].map((m) => m[1]))

function styleSources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return styleSources(path)
    if (name === 'design-tokens.css') return []
    if (name.endsWith('.css')) return [readFileSync(path, 'utf8')]
    if (name.endsWith('.vue')) return [...readFileSync(path, 'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1])
    return []
  })
}

// Colours outside design-tokens.css that have not yet been moved onto a token
// (map ramps, gradients, one-off illustrations). The number may only go down:
// new styles must use var(--nfq-…) tokens. Lower this when you migrate more.
const LITERAL_COLOUR_CEILING = 471 // pinned design values restored after #403 (e2e 14H137A–C, 14H150, 14H153)

describe('design tokens', () => {
  it('Midnight only overrides tokens that Daylight defines', () => {
    const light = names(lightBlock)
    for (const name of names(midnightBlock)) expect(light.has(name), name).toBe(true)
  })

  it('keeps the original institutional sidebar, canvas and brand values', () => {
    expect(lightBlock).toContain('--nfq-side:#0c1f30;')
    expect(lightBlock).toContain('--nfq-canvas:#f4f5f7;')
    expect(lightBlock).toContain('--nfq-brand:#2979ff;')
    expect(midnightBlock).toContain('--nfq-canvas:#091a29;')
  })

  it('does not grow the number of literal colours outside the token file', () => {
    const count = styleSources(SRC)
      .map((css) => css.replace(/\/\*[\s\S]*?\*\//g, ''))
      .reduce((n, css) => n + (css.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d/g) ?? []).length, 0)
    expect(count).toBeLessThanOrEqual(LITERAL_COLOUR_CEILING)
  })
})
