/**
 * `bun run rules:extract [rulesDir=rules]`: writes `<dir>/extracted/<name>.txt`
 * for every PDF in `<dir>`, with `<!-- page N -->` markers so a reader can cite
 * a page, and `<dir>/extracted/raw/<name>.txt` in content-stream order
 * (`pdftotext -raw`), which keeps two-column paragraphs whole. Requires poppler.
 *
 * `rules/` is gitignored here. The private `daggerheart-town/dh-rules` repo is
 * the source of record and commits the extract for cloud sessions.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

function pageCount(pdf: string): number {
  const out = spawnSync('pdfinfo', [pdf], { encoding: 'utf8' }).stdout
  return Number(/Pages:\s+(\d+)/.exec(out)?.[1] ?? 0)
}

function extract(pdf: string, raw: boolean): string {
  const pages: string[] = []
  const n = pageCount(pdf)
  for (let p = 1; p <= n; p++) {
    const args = ['-f', String(p), '-l', String(p), ...(raw ? ['-raw'] : []), pdf, '-']
    pages.push(`<!-- page ${p} -->\n${spawnSync('pdftotext', args, { encoding: 'utf8' }).stdout}`)
  }
  return pages.join('\n')
}

export function extractAll(dir: string): void {
  mkdirSync(join(dir, 'extracted/raw'), { recursive: true })
  for (const file of readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.pdf'))) {
    const pdf = join(dir, file)
    const name = basename(file, '.pdf')
    writeFileSync(join(dir, 'extracted', `${name}.txt`), extract(pdf, false))
    writeFileSync(join(dir, 'extracted/raw', `${name}.txt`), extract(pdf, true))
    console.log(`✓ ${file}`)
  }
}

if (import.meta.main) extractAll(process.argv[2] ?? 'rules')
