import { jsonResponse as json } from '@srdtown/api'
import type { APIRoute } from 'astro'
import type { CollectionName } from 'daggerheart-reference'
import { COLLECTION_NAMES, collectionFile, EDITION_PATHS } from 'daggerheart-reference/api'

/** `/api/v1/<srd version>/<collection>.json`: a whole collection. */
export const getStaticPaths = () =>
  EDITION_PATHS.flatMap((edition) =>
    COLLECTION_NAMES.map((collection) => ({ params: { edition, collection } })),
  )

export const GET: APIRoute = ({ params }) =>
  json(collectionFile(params.collection as CollectionName))
