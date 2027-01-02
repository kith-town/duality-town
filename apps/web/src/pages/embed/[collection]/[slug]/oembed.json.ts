import type { APIRoute } from 'astro'
import type { Entity } from 'daggerheart-reference'
import { withPlaytest } from '../../../../lib/srd'
import { EMBEDDABLE, type Embeddable, embedSize, embedSnippet, SITE } from '../../../../og/embed'
import { ogPath } from '../../../../og/preview'

export function getStaticPaths() {
  return EMBEDDABLE.flatMap(collection =>
    withPlaytest(collection).map(entity => ({
      params: { collection, slug: entity.slug },
      props: { collection, entity }
    }))
  )
}

/** oEmbed 1.0 (https://oembed.com), type `rich`: the iframe, as a pasted link's embed. */
export const GET: APIRoute = ({ props }) => {
  const { collection, entity } = props as { collection: Embeddable; entity: Entity<Embeddable> }
  return new Response(
    JSON.stringify({
      version: '1.0',
      type: 'rich',
      provider_name: 'Duality.town',
      provider_url: SITE,
      title: entity.name,
      html: embedSnippet(collection, entity),
      ...embedSize(collection, entity),
      thumbnail_url: `${SITE}${ogPath(collection, entity.slug)}`,
      thumbnail_width: 1200,
      thumbnail_height: 630
    }),
    { headers: { 'Content-Type': 'application/json+oembed; charset=utf-8' } }
  )
}
