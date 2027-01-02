# Licence

## Site code

The source code in this repository (everything except the game data described below) is
© Duality.town contributors. A code licence has not been chosen yet.

## Game content

Duality.town is an unofficial fan project. It uses Public Game Content from the
**Daggerheart System Reference Document 2.0** under the
[Darrington Press Community Gaming License](https://darringtonpress.com/license) (DPCGL).
It is not affiliated with, sponsored by, or endorsed by Darrington Press or Critical Role.

Required attribution (DPCGL 2.0 §4.1):

> This product includes materials from the Daggerheart System Reference Document 2.0, © Critical
> Role, LLC. under the terms of the Darrington Press Community Gaming (DPCGL) License. More
> information can be found at https://www.daggerheart.com. There are no previous modifications by
> others.

Entries tagged Playtest come from [The Void](https://www.daggerheart.com/thevoid/), Darrington
Press's playtest material (version 2026-07-09), word for word. DPCGL §1.9.2 covers it for
non-commercial use. Its attribution is in `packages/daggerheart-reference/lib/playtest.ts`:

> This product includes playtest materials from The Void, © Critical Role, LLC. under the terms of
> the Darrington Press Community Gaming (DPCGL) License. More information can be found at
> https://www.daggerheart.com. There are no previous modifications by others.

**The source of truth is the license itself**, kept in the private `kith-town/dh-rules` repo
(`license/` and its extracted text). Check it there before any licensing decision; this file is a
summary.

What this means for contributors:

- Only text that appears in the SRD may go in `packages/daggerheart-reference/data/`. The one
  exception is `data/playtest/`, which holds The Void's text and nothing else.
- No Darrington Press or Critical Role logos, art, maps, card frames or trade dress (§1.5).
  The one exception is the ten Domain icons, which are part of SRD 2.0 (§1.6). They are in
  `apps/web/public/domains/`, cropped from SRD p.7 in `kith-town/dh-rules` (`srd/images/domains/`)
  with their alpha strengthened so they can be recoloured. The Blood icon (`blood.png`) is this
  site's own drawing, since The Void's is not in the SRD.
- "Daggerheart" (a Name Mark) never in a title, chapter title, logo or front page; in
  descriptive text always as "Daggerheart™ Compatible" (§2.5).
- Websites and apps are not a listed Permitted Format (§1.9).
