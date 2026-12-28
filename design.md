# Design

How the site looks and reads. `docs/app.css` holds the values; if this file and the CSS disagree, the CSS is right.

## Purpose

Two questions: where should this use go, and what could this site become. Every element helps answer one of them or is removed.

## Layout

- Wide screens: a scrolling pane on the left and the map on the right. The method page uses the full width.
- 1000px and below: the pane fills the screen, and a List/Map switch at the bottom shows the map.
- 560px and below: smaller thumbnails, two use buttons to a row, facts in one column.
- Nothing scrolls sideways except the use-group buttons.

## Color

Variables on `:root`, with dark values under `[data-theme="dark"]`. The map reads the same variables.

| Variable | Use |
|---|---|
| `--paper`, `--card`, `--raise` | Page, card and raised surfaces |
| `--ink`, `--ink-2`, `--ink-3` | Text, secondary text, quiet text |
| `--line`, `--line-2` | Borders and dividers |
| `--fit` | A site that passes every requirement |
| `--open` | A site one fact short |
| `--out` | A site that is ruled out |
| `--focus` | Focus ring |

Fit, open and out are the only status colors. Each also differs by icon, wording or marker shape, so color is never the only signal: on the map, fits are filled dots and open sites are rings.

## Type

Host Grotesk for text and Geist Mono for code, both served from `docs/fonts/`. Body text is 15px. Numbers that line up use tabular figures.

## Writing

- Plain words and short sentences, in sentence case.
- No small label above a heading, no marketing tone, no praise of the project.
- Lead with the answer, then the reason. "Fails: the nearest 230 kV line is 14 mi away."
- Missing data reads "not on record". "None within 100 mi" means the search ran and found nothing.
- Every number has a source link on the site page or the method page.
- Label estimates and our own thresholds as such.

## Interaction

- Links and buttons are real elements with visible focus. The first tab stop is a skip link.
- The URL holds the use, state, priority, filter and tab, so any view can be shared.
- Every view has loading, error and empty states.
- Motion is limited to state changes and is off under `prefers-reduced-motion`.
- The theme follows the system until the reader picks one.

## Images

Aerial photographs come from USDA NAIP and show the capture year. Where an early capture exists, two buttons switch between the years. The photograph does not mark the property line.
