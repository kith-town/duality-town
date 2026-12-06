/**
 * `bun run api:contract`: check the dataset API's v1 contract against the published baseline.
 * `--update` rewrites the baseline: only for an additive change (spec §4), never to let a removal through.
 */
import { contract } from '../lib/api'

const path = new URL('./baselines/api-v1-contract.json', import.meta.url)
if (process.argv.includes('--update')) {
  await Bun.write(path, `${JSON.stringify(contract(), null, 2)}\n`)
  console.log(`wrote ${path.pathname}`)
} else {
  const { contractBreaks } = await import('../lib/apiContract')
  const breaks = contractBreaks(await Bun.file(path).json(), contract())
  for (const b of breaks) console.error(`✗ ${b}`)
  process.exit(breaks.length ? 1 : 0)
}
