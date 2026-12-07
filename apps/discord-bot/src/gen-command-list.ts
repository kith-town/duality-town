import { join } from 'node:path'
import { renderCommandListModule } from './commandList'

export const GENERATED = join(import.meta.dir, '../../web/src/generated/discordCommands.ts')

if (import.meta.main) {
  await Bun.write(GENERATED, renderCommandListModule())
  Bun.spawnSync(['bunx', 'biome', 'format', '--write', GENERATED], { stdout: 'inherit' })
  console.log(`Wrote ${GENERATED}`)
}
