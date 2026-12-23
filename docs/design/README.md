# retro-puck design guide: "Wax Pack"

retro-puck looks like a stack of original hockey cards from the late 1970s and early 1980s:
cream card stock, heavy ink outlines, a two-ink print job (rink red and ice blue) with a gold
highlight, condensed sporty headlines and typewriter-style numbers on the "card back" tables.

It is an **original** look inspired by the era. By default it uses no league or team logos,
marks, colours or photos, and copies no specific card set, video game or broadcast package. Team
"stamps" use our own four tones, picked from the team id, never a team's real colours.

## Image sources

Settings has a three-way switch for team logos and player pictures, kept in the browser:

- **Original** (default): stamps and monograms drawn by the app.
- **NHL**: logos and headshots hotlinked from `assets.nhle.com` for private viewing. Nothing is
  copied into the repo, the database or the asset store. A missing image falls back to Original.
- **Custom**: images from our own asset store, pushed by a generator or uploaded in Settings
  ([contract](custom-assets.md)). Subjects without one fall back to Original.

`TeamMark` and `PlayerPhoto` (`web/src/marks.tsx`) pick the image; pages never build image URLs.

The code lives in `web/src/styles/` (`tokens.css`, `base.css`, `components.css`) and
`web/src/ui.tsx`. Components use the tokens only: no raw colours or sizes outside `tokens.css`.

## Principles

1. **Data first.** Tables and numbers are the product. Decoration sits around them, never in
   them.
2. **Print, not glass.** Flat colour, solid 2 px ink outlines and a hard offset "misprint"
   shadow. No gradients on surfaces, no blur shadows, no glassmorphism.
3. **One hand, one thumb.** Everything works at 375 x 812 CSS px (iPhone 13 mini). Tap targets
   are at least 44 px. Wide tables scroll sideways inside their own card, never the page.
4. **Calm motion.** Short 160 ms eases on hover and press. All motion stops under
   `prefers-reduced-motion`.
5. **Day game, night game.** Light and dark schemes follow the device setting through the same
   tokens.

## Colour

| Token                     | Light                  | Dark                   | Use                                    |
| ------------------------- | ---------------------- | ---------------------- | -------------------------------------- |
| `--rp-paper`              | `#f4ecd8`              | `#121a2e`              | Page background (card stock)           |
| `--rp-paper-raised`       | `#fbf6e9`              | `#1b2540`              | Cards, panels, inputs                  |
| `--rp-paper-sunk`         | `#e9dec3`              | `#0d1323`              | Table header rows, hover               |
| `--rp-ink`                | `#1c2541`              | `#f1e9d4`              | Text, outlines, offset shadow          |
| `--rp-ink-soft` / `faint` | `#4a5068`              | `#c3bfb0`              | Secondary and tertiary text            |
| `--rp-rule`               | `#cdbf9e`              | `#34405f`              | Dashed table rules, dividers           |
| `--rp-red`                | `#c8352e`              | `#ef6a5c`              | Primary ink: panel banners, primary UI |
| `--rp-blue`               | `#2f6f9f`              | `#7fb4dc`              | Second ink: links, secondary panels    |
| `--rp-gold`               | `#e0a526`              | `#f0bb48`              | Highlight: meters, focus, feature text |
| `--rp-band`               | `#1c2541`              | `#070b16`              | Masthead and ink panel titles          |
| `--rp-ramp-0` ... `-4`    | ice ramp               | ice ramp               | Coverage grid, five steps              |
| `--rp-series-1` / `-2`    | `#c8352e` / `#2f6f9f`  | `#ef6a5c` / `#4a9ad8`  | Chart series in fixed order            |
| `--rp-pct-0` ... `-4`     | blue to neutral to red | blue to neutral to red | Percentiles, five steps of 20          |

Text on `--rp-red`, `--rp-blue` and `--rp-band` uses `--rp-on-accent` / `--rp-on-band`. Body
text on paper is above WCAG AA (ink on paper is about 13:1). Highlighted stat values use
`--rp-red-deep`.

## Type

Fonts are self-hosted from npm (`@fontsource/*`), so the app makes no third-party font
requests. All three are under the SIL Open Font License 1.1; copies are in
[`licenses/`](licenses/).

| Role    | Family                | Weights       | Where                                      |
| ------- | --------------------- | ------------- | ------------------------------------------ |
| Display | Big Shoulders Display | 700, 800, 900 | Titles, panel banners, nav, buttons, tiles |
| Body    | IBM Plex Sans         | 400, 600      | Running text, labels, names in tables      |
| Numbers | IBM Plex Mono         | 400, 600      | Stat cells, slider readouts, error keys    |

Display text is always uppercase with slight tracking. The wordmark is display 900, slanted.

Fluid scale (`clamp`, 375 px to 1280 px):

| Token             | 375 px | 1280 px | Use                           |
| ----------------- | ------ | ------- | ----------------------------- |
| `--rp-text-xs`    | 12     | 12      | Captions, crumbs, tile labels |
| `--rp-text-sm`    | 14     | 14      | Table cells, meta             |
| `--rp-text-md`    | 16     | 16      | Body                          |
| `--rp-text-lg`    | 18     | 20      | Panel titles, nav, buttons    |
| `--rp-text-xl`    | 24     | 32      | Section titles, tile values   |
| `--rp-text-title` | 28     | 40      | Page titles (`PageHead`)      |
| `--rp-text-2xl`   | 32     | 48      | `h2`                          |
| `--rp-text-3xl`   | 40     | 64      | Page titles                   |

Inputs are never below 16 px, so iOS Safari does not zoom on focus.

## Space, shape, depth

- Spacing steps of 4 px: `--rp-space-1` (4) to `--rp-space-7` (48). Page gutters are fluid,
  `--rp-gutter` 12 px on phones to 32 px on desktop. Content caps at `--rp-content-max` (96 rem), so wide screens get room for two columns.
- Radii: 4 px for buttons, inputs and tiles; 10 px for panels and cards; pills for switches.
- Outline: `--rp-border`, 2 px solid ink, on every card, panel, button and input.
- Depth: `--rp-shadow-offset` (4 px) on panels and hovered cards, `--rp-shadow-offset-sm`
  (2 px) on buttons and cards at rest. Pressing a button slides it into its shadow.

## Layout and breakpoints

Two breakpoints, `40rem` (640 px) for the shell and `--rp-cols-min` (64 rem, 1024 px) for
columns:

- **Phone (< 640 px):** a slim masthead with the wordmark only, which scrolls away; section nav
  becomes a fixed bottom tab bar with icons (respects `safe-area-inset-bottom`); tiles in two
  columns; buttons in the acquisition panel go full width.
- **Tablet and desktop:** one sticky ink bar holds the wordmark and the section tabs (the tagline
  shows only above 80 rem). The current tab is a paper tab with a gold top edge, standing on the
  red pinstripe.
- **Wide (≥ 1024 px):** `Columns` (ui.tsx) puts related panels side by side: `half`,
  `main-side` (2:1) or `side-main` (1:2); each column is a `Stack`. Below that they stack.

Density: put related things side by side before stacking them, keep the page title on the same
row as the page's controls, and prefer one table with a `tr.subhead` or a view switch over two
panels with the same columns. Table rows are 4 px padded; controls are `--rp-control` (32 px)
tall on mouse screens and keep the 44 px `--rp-tap` on touch screens (`pointer: coarse`).

Everything else is intrinsic: grids use `repeat(auto-fit, minmax(min(100%, X), 1fr))`, so cards,
leader panels and sliders reflow on their own between those sizes.

## Number and date formats

Every page formats values with the helpers in `web/src/stats/format.ts`, never with `toFixed`
or `toLocaleString` in a component, so the same kind of value reads the same everywhere.

| Value                               | Format                                               | Helper                          |
| ----------------------------------- | ---------------------------------------------------- | ------------------------------- |
| Missing                             | `–` (en dash)                                        | `DASH`                          |
| Counts                              | `1,234`                                              | `count`                         |
| Ice time, game clock                | `21:43`, also past an hour (`3910:03`)               | `toi`, `toiMinutes` (NST)       |
| Save %, points %                    | `.915`                                               | `svPct`                         |
| Other percentages, in a `%` column  | `52.3`                                               | `percent`, `fractionPct`, `pct` |
| Other percentages, standing alone   | `52.3%`                                              | same, with `sign: true`         |
| Per-game rates (P/GP, GAA, GF/GP)   | `2.87`                                               | `perGame`, `num(v, 2)`          |
| Plus/minus, goal differential       | `+3`, `-2`, `0`                                      | `plusMinus`                     |
| Rates around zero (xGF% Rel, G-ixG) | `+1.5`, `-0.42`                                      | `signed(v, digits)`             |
| League rank                         | `12th`                                               | `ordinal`                       |
| Dates (UTC, so a day never slips)   | `Nov 2`, `Nov 2, 2024`, `Saturday, November 2, 2024` | `dateLabel`                     |
| Seasons                             | `2024-25`                                            | `seasonLabel`                   |

## Components

- **Panel** (`<Panel title tone note>`): a card with a banner title. Red by default, `blue`
  for secondary content (leaders, goalies, NST), `ink` for controls and sign-in.
- **Stat table** (`table.stats` inside `<TableScroll>`): mono numbers, right-aligned; first
  column pinned while the rest scrolls; dashed row rules; gold row hover; `.em` marks the key
  stat in deep red. Scroll shadows show when more columns are off screen. The scroll box is
  focusable and labelled for keyboard users. Text columns (names, teams, infractions) take
  `.text` on both the header and the cells so they line up on the left. When two blocks of rows
  share columns (goals and shots by period), they are one table with a `tr.subhead` header row
  between them, never two tables stacked.
  Column abbreviations use `<Abbr k="GP" />` (glossary in `web/src/ui.tsx`) so the header has a
  tooltip. Player tables let you sort with `useSort`: a header click sorts best first (lowest
  first for GAA), a second click returns to the default order, and the sorted header turns red
  with an arrow.
- **Tab title**: every page calls `usePageTitle("Harbor City Comets")`, giving
  "Harbor City Comets · retro-puck".
- **Page head** (`PageHead`): one row with an optional mark, then crumbs (small caps with a back
  arrow) over the title over a line of facts (`meta`), then the page's controls (`actions`:
  season picker, game-type switch) at the right. On phones the controls wrap under the title. A
  wide view switch goes in a second row (children).
- **Season picker** (`.season-pick select`): a select drawn like a button.
- **Stat line** (`StatLine`): joined cells, caption over number, the compact form of tiles for
  a page head (team record, player career totals). The `feature` cell is ink. Three to a row on
  phones.
- **Switch** (`Switch`): the segmented switch with buttons, for views inside a page that share
  one panel (a player's Box score / NST 5v5 / NST all situations). Use it instead of a second
  panel with the same rows. A panel's switch goes in its `tools` strip under the title.
- **Coverage page**: totals as a StatLine with the overall meter under it; the by-season grid
  and failures beside the acquisition controls.
- **Settings page**: the image-source switch in a narrow column beside the custom image list.
- **Card lists** (seasons, teams, player search): compact cards, one row each on phones.
- **Team page**: one page per team, on the latest season unless the path or `?season=` names
  one. Record in the head, roster (skaters and goalies in one panel) beside the schedule and the
  franchise history, whose rows switch seasons; lineup chart below.
- **Segmented switch** (`.toggle`): Regular season / Playoffs, ink pill on the current one.
- **Buttons**: default (paper), `.primary` (red), `.secondary` (blue). 36 px tall with a mouse,
  44 px on touch screens.
- **Tiles** (`dl.tiles`): caption over a big display number; `.feature` inverts to ink for the
  headline figure, optionally with a `.meter`.
- **Cards** (`.card-grid` > `.card`): season, team and player-search results. The title link
  stretches over the whole card. Teams and players carry a round **stamp** with a short code.
- **Player card**: a "card front" with a striped monogram block, a position stamp, a red career
  line (latest team, season span, season count), bio facts (age, imperial and metric size) and
  career tiles summed from the rows on screen. Rates (points per game, save %, GAA) come from the
  raw counts, not an average of season rates. On phones the name sits beside the picture and the
  bio and tiles run full width; an odd headline tile spans both columns.
- **Season chart** (`<SeasonChart>`): stacked bars in HTML, one per season, in `--rp-series-N`
  colours with a legend for two series. A readout above the plot shows the hovered or focused
  season and falls back to the career high. The season table under it is its table view.
- **Career rows**: season tables end with a `tfoot` career row on sunk paper. Career highs get a
  gold underline (`.best`), explained in the panel note; rate highs only count seasons with at
  least half the busiest season's games.
- **Banner**: gold left edge for notices, red for errors. **Loading**: a small sliding puck.
- **Coverage grid**: five-step ice ramp plus a hatched "not available" cell and a legend.
- **Calendar** (`web/src/games/GameCalendar.tsx`): a month grid of a team's games, or of a
  player's team's games with the player's line, on the team and player pages. Each game is an
  outlined chip linking to its review: opponent (`vs` home, `@` away), a result badge (red
  filled W, ink L, blue OTL) and the score; upcoming games are dashed with the local puck-drop
  time; a gold corner marks playoffs; hatching marks a final whose box score hasn't loaded.
  Today gets a gold inset outline. Season and month sit in the page query, so back returns to the
  same month. The calendar is a size container: when it is narrow (a phone, or a side column)
  weekday names shorten to one letter, cells shrink and the month stepper drops its labels.
- **Game review** (`#/games/{id}`): a scoreboard card (both teams with marks and display
  scores, the winner in red, the status pill between them) with the linescore (goals and shots
  by period, one table) built in. Below, on wide screens: one timeline of goals and penalties by
  period (penalties quieter, with minutes in place of the score) beside team comparison bars
  (away blue on the left, home red on the right) and an original line-drawn rink shot map (home
  shoots right). Then one box score panel with a team switch (skaters, then goalies), and the
  shift chart.
- **Gantt** (`web/src/games/Gantt.tsx`): one row per player, bars on a shared axis, grouped
  forwards / defense / goalies under sunk-paper group rows. The name column (with a short mono
  note such as TOI or GP) stays pinned while the plot scrolls sideways; phones show last names
  only. Major ticks (period breaks, month starts) draw a rule down the plot. A readout above the
  plot names the hovered or tapped bar; the bars themselves are hidden from screen readers and
  a "Table view" disclosure under the chart carries the same numbers. Two uses:
  - **Shift chart** (game review, when shifts are loaded): every shift on one game clock
    (regulation 20:00 periods, overtime to its end, shootout left out), away team blue
    (`--rp-series-2`) and home team red (`--rp-series-1`) as in the team comparison bars. Goals
    are dots on the axis with a dashed rule in the scoring team's colour; penalties are hollow
    diamonds.
  - **Lineup by game** (team season page): a cell per game the player dressed for, shaded on
    the coverage ramp by ice time (under 12:00, 12:00+, 16:00+, 20:00+; a goalie's full game is
    the top step), a dashed outline for a backup goalie who didn't play, and a gap for a game
    out of the lineup. Only games with a loaded box score are columns.
- **Leaders** (`web/src/stats/Leaders.tsx`, catalog in `api/src/routes/leader-views.ts`): a
  blue panel of small category cards, each the top rows of one stat: rank in faint mono, the
  name (with team or season as a mono note), the value right-aligned; the leader sits on a gold
  strip with a bigger deep-red number. The panel's `tools` hold Switches for who (skaters,
  goalies, teams), span (career or single season, franchise panels) and position. Only
  categories with data show, so old seasons and missing NST tables drop cards instead of
  showing empty ones. Phones show six cards and an "All categories" button. A card's title opens
  `#/leaders/{scope}/{stat}`: the full ranked table with every column of the scope, the ranked
  column in red, column headers switching the ranked stat, and a controls row (category,
  who, span, position, minimum games, rows). Rates need a quarter of the most games played in
  the view, which the page states. Season page: league leaders under the table and leaders;
  team page: team leaders for the season beside franchise leaders.
- **Percentile bars** (`web/src/analytics/Profile.tsx`): one row per stat: label, value, then a
  bar ending in a round badge, with a tick at the middle. Players show their percentile among
  the season's forwards, defensemen or goalies; teams show their league rank, because "3rd of
  32" says more than a percentile there. Red is always the good end and blue the weak end, also
  for stats where lower is better. Usage and luck (ice time, zone starts, PDO) stay grey. Each
  bar is a button whose explanation shows in the readout under the bars. Strengths and weak
  spots above the bars name up to three stats in the top and bottom quarter.
- **Percentile table** (`HeatTable.tsx`): the same numbers as shaded cells, one row per season
  (player page, Percentiles view) or per player (team roster, League percentiles view), with a
  Percentile / Value switch and the colour key under the table. The number is always in the
  cell, so colour is never the only cue.
- **League map** (`LeagueMap.tsx`): two stats against each other for every team, forward,
  defenseman or goalie of a season, on the season and team pages. Dashed lines mark the medians
  and an axis flips when lower is better, so up and to the right is always better. The page's own
  team is drawn in red. A readout names the hovered or tapped dot, and a "Table view" carries the
  numbers and links.
- **Who gets a percentile** (`api/src/percentiles.ts`): players with at least a quarter of the
  most workload at their position, measured in the stat's own situation (power-play stats need
  power-play time). Everyone else keeps the value and shows a dash for the percentile.
- **ADJ P** (player season table): points scaled to a season with 6 goals per game, so seasons
  from different eras compare. It shows a dash until enough of that season's games are loaded.
- **Standings**: a scrolling segmented switch for the views (wild card, division, conference,
  league, playoffs, splits); blue group rows for divisions and "Wild card"; a red double rule
  under the last playoff spot; small mono tags after a team for clinch marks (gold for
  Presidents' Trophy and conference, blue for division and playoff spot, outlined for
  eliminated) and for the tiebreak step that split it from the team above. The playoff view is
  a bracket of small series cards with seed tags in deep red.

## App icon

The favicon is a small card: cream stock, ink outline and offset shadow, an ink puck with an
ice-blue face, and a red nameplate. It echoes the puck in the masthead wordmark and uses no
league or team marks. [Preview at every size, light and dark](screens/favicon.png).

- `web/public/favicon.svg` is the source. It is drawn on a 16 px grid so it stays crisp at 16
  and 32 px, and its shadow turns gold under `prefers-color-scheme: dark` so the card keeps its
  edge on dark tab strips.
- `uv run web/scripts/icons.py` regenerates `favicon.ico` (16, 32, 48), `apple-touch-icon.png`
  (180) and `icon-192.png` / `icon-512.png` from it. The PNGs put the card on a full-bleed band
  square inside the maskable safe circle, so `icon-512.png` doubles as the maskable icon.
- `web/public/manifest.webmanifest` and the `theme-color` tags in `web/index.html` use the
  masthead band: `#1c2541` light, `#070b16` dark.

## Do and don't

- Do add new colours as tokens in `tokens.css` with both a light and a dark value.
- Do keep link text equal to the thing it names (team, player, season); decoration such as
  stamps is `aria-hidden`.
- Don't use real team colours, logos, wordmarks, jersey designs or player photos in the
  Original source or in committed files; the NHL source only hotlinks them.
- Don't imitate a named card set, game or broadcast graphic package.
- Don't let a table widen the page; wrap it in `<TableScroll>`.

## Reference screens

Rendered with mock data (fictional teams and players) at 375 x 812 and 1280 px wide:
[phone, light 1](screens/mobile-light-a.png), [phone, light 2](screens/mobile-light-b.png),
[phone, dark](screens/mobile-dark.png), [desktop season](screens/desktop-season.png),
[desktop player](screens/desktop-player.png), [phone player](screens/mobile-player.png),
[phone player chart, dark](screens/mobile-player-chart-dark.png), [desktop coverage](screens/desktop-coverage.png),
[phone standings](screens/standings-mobile-wildcard.png),
[desktop playoff picture](screens/standings-desktop-playoffs.png). Games: [desktop calendar](screens/desktop-calendar.png),
[phone calendar](screens/mobile-calendar.png), [desktop game](screens/desktop-game.png),
[phone game, dark](screens/mobile-game-dark.png), [desktop shift chart](screens/desktop-shift-chart.png),
[phone shift chart, dark](screens/mobile-shift-chart-dark.png), [desktop lineup by game](screens/desktop-lineup.png). Leaders: [desktop league leaders](screens/desktop-leaders.png), [desktop full table, dark](screens/desktop-leaders-table-dark.png), [phone team leaders](screens/mobile-team-leaders.png). Analytics: [desktop player](screens/desktop-percentiles.png), [desktop roster](screens/desktop-roster-percentiles.png), [desktop league map](screens/desktop-league-map.png), [phone player, dark](screens/mobile-percentiles-dark.png). Custom image source: [phone](screens/custom-mobile.png), [phone dark](screens/custom-mobile-dark.png), [desktop settings](screens/custom-desktop-settings.png), [desktop roster](screens/custom-desktop-roster.png).
