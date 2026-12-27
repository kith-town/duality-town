import type { APIRoute } from 'astro'

/** Crawlers that gather text to train AI models, by the name each reads here. */
const TRAINING_CRAWLERS = [
  'Amazonbot',
  'anthropic-ai',
  'Applebot-Extended',
  'Bytespider',
  'CCBot',
  'Claude-Web',
  'ClaudeBot',
  'cohere-ai',
  'Diffbot',
  'Google-CloudVertexBot',
  'Google-Extended',
  'GoogleOther',
  'GPTBot',
  'meta-externalagent',
  'MistralAI-Training',
  'omgili'
]

/**
 * Open to search engines, closed to AI training (Jrvs, Dec 27), and where the sitemap is.
 * Staging's pages and the sign-in pages say noindex themselves, which a crawler has to read
 * them to see, so neither is closed here.
 */
export const GET: APIRoute = ({ site }) =>
  new Response(
    [
      'User-agent: *',
      'Content-Signal: search=yes,ai-train=no',
      'Disallow: /auth/',
      'Allow: /',
      '',
      ...TRAINING_CRAWLERS.map(name => `User-agent: ${name}`),
      'Disallow: /',
      '',
      `Sitemap: ${new URL('/sitemap-index.xml', site).href}`,
      ''
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
  )
