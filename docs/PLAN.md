# Plan

The living plan is the "Duality.town app plan" doc
(https://claude.ai/artifact/QWTwi4aUfd2UhEdeFhxwjy). In short:

1. **Phase 0, Foundations:** this repo, `dh-rules`, CI, Cloudflare deploy.
2. **Phase 1, SRD reference:** SRD 2.0 imported into `daggerheart-reference` (every entity cites
   its SRD page), list and detail pages for every collection, search, a JSON API at `/api`, the
   chosen visual style, DPCGL attribution.
3. **Phase 2, Tools:** domain-card browser, printable stat blocks, encounter calculator, dice
   (`@randsum/daggerheart`).
4. **Phase 3, the Builder (`/build`):** the character builder, local-first, React + TanStack Router in
   the same build; Discord sign-in and D1 for saved and shared sheets.
5. **Phase 4, Campaign (`/campaign`):** games, live party view, Fear tracker, countdowns; SQLite
   Durable Object rooms, D1, R2, preview deploys with their own data.

Licensing gate before launch: the DPCGL restricts "Daggerheart" in a title or branding. Ask
Darrington Press about the site name first.
