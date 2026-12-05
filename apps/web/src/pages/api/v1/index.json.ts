import { editionsIndex } from 'daggerheart-reference/api'
import { json } from '../../../lib/json'

/** `/api/v1/index.json`: which SRD versions the API serves. */
export const GET = () => json(editionsIndex())
