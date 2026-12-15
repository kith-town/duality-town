import type { APIRoute } from 'astro'
import type { CollectionName } from 'daggerheart-reference'
import {
  COLLECTION_NAMES,
  EDITION_PATHS,
  type EditionPath,
  schemaFile,
} from 'daggerheart-reference/api'
import { jsonResponse as json } from 'kithtown/api'

/** `/api/v1/<srd version>/<collection>.schema.json`: the JSON Schema of one item. */
export const getStaticPaths = () =>
  EDITION_PATHS.flatMap((edition) =>
    COLLECTION_NAMES.map((collection) => ({ params: { edition, collection } })),
  )

export const GET: APIRoute = ({ params }) =>
  json(schemaFile(params.edition as EditionPath, params.collection as CollectionName))
