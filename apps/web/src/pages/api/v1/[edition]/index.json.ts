import type { APIRoute } from 'astro'
import { EDITION_PATHS, type EditionPath, manifest } from 'daggerheart-reference/api'
import { jsonResponse as json } from 'kithtown/api'

/** `/api/v1/<srd version>/index.json`: the edition's manifest. */
export const getStaticPaths = () => EDITION_PATHS.map((edition) => ({ params: { edition } }))

export const GET: APIRoute = ({ params }) => json(manifest(params.edition as EditionPath))
