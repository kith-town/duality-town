import { describe, expect, test } from 'bun:test'
import { COMMANDS } from '../commands'
import { entryPointCommand } from '../entryPoint'

describe('the Entry Point command', () => {
  test('launches the Activity through Discord', () => {
    expect(entryPointCommand).toEqual({
      name: 'launch',
      description: 'Open Campaigns, the Duality.town Activity',
      type: 4,
      handler: 2,
    })
  })

  test('stays out of the listed commands', () => {
    expect(COMMANDS.map((c) => c.name)).not.toContain(entryPointCommand.name)
  })
})
