import { characterJsonSchema } from '../../../builder/schema'
import { json } from '../../../lib/json'

/** `/api/v1/character.schema.json`: the JSON Schema of one exported character. */
export const GET = () => json(characterJsonSchema())
