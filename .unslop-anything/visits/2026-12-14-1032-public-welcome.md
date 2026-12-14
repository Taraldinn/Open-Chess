Dr. Unslopovich's diagnosis
Verdict: A chess results page dressed as a product launch, with a podium that leaves out a team tied for third.
Stack: Next.js 16 (App Router), Tailwind v4, Space Grotesk, green primary. Web app.
Reviewed: uncommitted public welcome page (/t/[slug]), running app: dark at pane width and 375, light at 1280. Task: find the results, draw or standings.
Score: 14/24 Admitted  Task path 2 · Truth 2 · Native fit 3 · States ~3 · Access 2 · Specificity 2
Performance: Not profiled. Static lead: the header animates background-position forever.

Critical
- PublicPageClient.tsx:178 podium takes the first 3 rows, so ArchKnights shows alone in third although DELL Knight is level ("3=" on the Team Tab) -> include everyone sharing a place, or list by place.
- PublicPageClient.tsx:299 the "Live sync" badge is dark text on the teal header in light mode, unreadable -> no dark-on-colour badge in the header.

Noticeable
- PublicPageClient.tsx:279-347 header, stat row and podium push the menu below the fold (first tile at about 690px of 812 on a phone) -> menu or result first, shorter header, drop the stat row.
- public-home.css:9 blue-to-purple animated gradient, unrelated to the green brand -> flat brand surface.
- PublicHome.tsx Tiles: six unrelated colour gradients, an icon square and a restating caption on every item -> one quiet list, one accent.
- PublicHome.tsx Podium and PublicPageClient.tsx:145-160: medal and page-title emoji standing in for icons -> rank numerals, no emoji.
- public-home.css: floating knight, shine sweep, fade-up on every tile, hover lift -> remove.
- RealtimeListener.tsx:41 "Live sync" on a finished tournament -> show only while running.

Minor
- PublicPageClient.tsx:282 tracked-capitals "Welcome to" eyebrow; same style on section headings (PublicHome.tsx:35, Schedule, Staff) and Team Tab header row.

Worth keeping
- Real links and a URL per section, releases respected, joint champions named, champion banner only once finished, reduced-motion fallback.

Proposed direction (awaiting answer)
- Product: public page where players and spectators check a chess event's results, draw and standings.
- Use: a phone in a noisy hall between rounds, a few seconds at a time; sometimes a projector.
- Character: sporting, exact, scoresheet-like.
- Bright spot: the result: champions when finished, the current round while running.
- Signature: the logo's 2x2 board squares, with tabular score figures.

Not checked
- 768 and 1920 widths, 200% zoom, screen reader, keyboard order, inner pages, signed-out view, fresh-context review, performance.
