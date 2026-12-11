import { jsonResponse } from '@srdtown/api'
import type { APIRoute } from 'astro'
import { all, COLLECTIONS, type CollectionName } from 'daggerheart-reference'

/** `/api/<collection>.json`: the whole collection as the site uses it, pre-rendered. */
export function getStaticPaths() {
  return (Object.keys(COLLECTIONS) as CollectionName[]).map((collection) => ({
    params: { collection },
  }))
}

export const GET: APIRoute = ({ params }) => {
  const collection = params.collection as CollectionName
  // One line, no closing newline: the bytes the site has always fetched.
  return jsonResponse(all(collection), { indent: 0, newline: false })
}
