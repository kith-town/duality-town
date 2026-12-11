import { jsonResponse as json } from '@srdtown/api'
import type { APIRoute } from 'astro'
import { all, type CollectionName } from 'daggerheart-reference'
import { COLLECTION_NAMES, EDITION_PATHS, entityFile } from 'daggerheart-reference/api'

/** `/api/v1/<srd version>/<collection>/<slug>.json`: one entity. */
export const getStaticPaths = () =>
  EDITION_PATHS.flatMap((edition) =>
    COLLECTION_NAMES.flatMap((collection) =>
      all(collection).map((item) => ({ params: { edition, collection, slug: item.slug } })),
    ),
  )

export const GET: APIRoute = ({ params }) => {
  const collection = params.collection as CollectionName
  const item = all(collection).find((e) => e.slug === params.slug)
  return item ? json(entityFile(collection, item)) : new Response(null, { status: 404 })
}
