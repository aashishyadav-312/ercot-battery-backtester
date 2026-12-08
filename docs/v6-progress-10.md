STATUS: done

Step 10: Home, tour, site report, Learn copy. Branch v6-10-home.

**What changed**
- Home (`web/src/pages/Home.tsx`, new code in `web/src/v6/home/`): hero keeps headline, map and the two buttons; the search box is now the main action (opens the global search, placeholder "Search a county, city, node or lat, lon"). The three figures are links: West vs Houston opens Studio at West with Houston in `cmp`; the share kept opens Studio at Houston on the day-ahead plan with `at=plan`; the best node opens `#/atlas?loc=<node>`.
- "Pick a tool" replaces "Four ways in": Atlas (top 5 nodes), Studio (monthly bars), Day replay (best day from walkthrough.json), Markets (hour by month map). Plain SVG, loaded when the cards come near the screen.
- Hub ranking with year, length and plan pills; a row click opens Studio at that hub. Live strip kept. Book a call band added.
- Removed from Home: What a schedule keeps, The gap that matters, Longer earns more per kW.
- Tour: five steps (search, Atlas, Studio sliders, Day replay, Markets). The card steps scroll their card into view.
- Site report: "Run a battery here", "Prices here" (Markets at that node), Book a call link at the end.
- Learn: Site guide has "Four ways to start"; five glossary terms (basis, duration curve, daily spread, what-if, toll equivalent); Limits has a what-if paragraph.
- Footer: every link checked by a test.

**Decisions**
- `at=plan` in a Studio address scrolls to that section once and is then removed (`v6/home/sectionJump.ts`, one hook line in StudioView).
- `HomeV5.tsx` is now a re-export of Home (App.tsx untouched). `HomeV5.test.tsx` deleted: it tested the old "Screen a site" box, removed on purpose.
- Home.test lost three tests for removed sections; v6/home/home.test.tsx covers their replacements.
- Day card only draws when walkthrough.json was solved for the page's hub, year, length and degradation; otherwise it links to Day replay.
- Mini charts use chart tokens (a repo test forbids amber in charts).

**Touched files I do not own (small, additive):** `v6/studio/StudioView.tsx` (one hook call), `data/glossary.json`, `v5/site/SiteReport.tsx`.

**Unverified:** the West vs Houston link relies on Step 8 to draw `cmp` in Studio; the link and address are tested, the rendering is not mine. Tour popover placement was not walked in a browser.

**See it:** `#/home` on the preview.
