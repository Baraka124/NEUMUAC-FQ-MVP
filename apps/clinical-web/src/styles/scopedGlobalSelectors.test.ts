import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// In a <style scoped> block, Vue compiles `:global(.ancestor) .child { … }` to
// `.ancestor { … }`: the descendant part is silently dropped and the rule
// restyles the whole ancestor. Midnight theme rules written this way recoloured
// the entire app frame instead of one heading. Use a plain ancestor selector
// (`.app-frame[data-nfq-theme="midnight"] .child`) instead.
const SRC = join(__dirname, '..')

function vueFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return vueFiles(path)
    return name.endsWith('.vue') ? [path] : []
  })
}

function scopedStyles(source: string): string[] {
  return [...source.matchAll(/<style\b[^>]*\bscoped\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1])
}

describe('scoped style selectors', () => {
  it('never follow :global(...) with a descendant selector', () => {
    const offenders: string[] = []
    for (const file of vueFiles(SRC)) {
      for (const css of scopedStyles(readFileSync(file, 'utf8'))) {
        for (const m of css.matchAll(/:global\([^)]*\)\s*[.#\[a-zA-Z>+~]/g)) {
          offenders.push(`${file.slice(SRC.length + 1)}: ${m[0]}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
