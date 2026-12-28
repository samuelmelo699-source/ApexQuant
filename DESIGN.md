# ModelCitizens interface guide

Use this guide for changes to the existing HTML app. Keep the current model, saved picks, grading, permissions, and API schedule independent of visual changes.

## Reading a prop

Prop Finder is card-only. Group cards by game or market using the existing filters. Preserve player headshots with initials as fallback, opponent, position, injuries, risk warnings, grade and matchup context. Use team color as a low-opacity accent from the cached event. Keep the original line, projection, direction, offered odds, model probability, implied probability, fair odds, EV and recent results distinct. Only display a historical real percentage when the graded sample supports it. Never substitute the model probability. Preserve unavailable prices and pushes as distinct states. Use the original offer in Why and keep the alternate-line slider separate.

Open Why as a native dialog on desktop and mobile. Keep the player portrait and close button visible. Stack content at 880px and below. Use initials if no photo loads. Preserve Escape, outside dismissal, focus return and scroll position. Use inline or mobile sheet fallback in older browsers.

## Visual system

Use the existing font stack with tabular figures. Favor 12px gaps, 12–14px card corners and 12–14px insets. Base surfaces use #15181d with #30343b rules. Use #efcb82 for selection, projections and fair prices. Preserve semantic grade, warning, positive and negative colors. Use one active navigation underline. Show keyboard focus independently of selection. Keep mobile controls comfortably spaced and avoid horizontal page overflow. Allow horizontal scrolling within chips and wide data tables.

| Tool | Visual emphasis |
| --- | --- |
| Prop Finder | Compact cards, quiet team tint, gold projection and Why action |
| Prop Outliers | Compact book prices and clearly labeled FPTS matchup rank, preserving rank direction |
| Gameday | Mint live indicator, aligned score digits and existing score-change motion |
| UnderEdge | Blue gradient with readable trap and action labels |
| OverEdge | Amber and orange within the existing restricted log |
| Simulator | Aligned numeric columns and clear open section headers |
| Model Report | Fine grid, stable axis labels, existing calibration and performance scales |
| Parlay Pieces | Team accent and dotted ticket separation with all odds visible |

## Interaction and release checks

Prefer cached content while refreshing. Use labeled skeletons for cold loads. Avoid blocking overlays, new polling or animation loops. Honor reduced motion. Keep visible button focus and avoid resetting vertical scroll during tab selection. Test long names, missing prices, TD props, pushes, disconnected data, and switching viewport while Why is open. Check 320, 390, 768, 1024, 1180 and 1440px. Check admin and public access separately. Compare scoring fixtures and network counts with the same baseline before release. Never publish fixtures or admin data.
