import { editionsIndex } from 'daggerheart-reference/api'
import { jsonResponse as json } from 'kithtown/api'

/** `/api/v1/index.json`: which SRD versions the API serves. */
export const GET = () => json(editionsIndex())
