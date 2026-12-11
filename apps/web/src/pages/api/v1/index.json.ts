import { jsonResponse as json } from '@srdtown/api'
import { editionsIndex } from 'daggerheart-reference/api'

/** `/api/v1/index.json`: which SRD versions the API serves. */
export const GET = () => json(editionsIndex())
