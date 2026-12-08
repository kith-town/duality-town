import { join } from 'node:path'
import { renderSampleRepliesModule } from './sampleReplies'

export const GENERATED = join(import.meta.dir, '../../web/src/generated/discordSamples.ts')

if (import.meta.main) {
  await Bun.write(GENERATED, renderSampleRepliesModule())
  Bun.spawnSync(['bunx', 'biome', 'format', '--write', GENERATED], { stdout: 'inherit' })
  console.log(`Wrote ${GENERATED}`)
}
