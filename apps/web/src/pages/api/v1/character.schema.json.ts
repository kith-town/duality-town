import { jsonResponse as json } from '@srdtown/api'
import { characterJsonSchema } from '../../../builder/schema'

/** `/api/v1/character.schema.json`: the JSON Schema of one exported character. */
export const GET = () => json(characterJsonSchema())
