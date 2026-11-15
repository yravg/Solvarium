---
name: Solvarium public site
description: A lock-out / tag-out isolation board for a planning engine that never leaves the client's network.
colors:
  ink: "#0f172a"
  ink-2: "#273449"
  ink-hover: "#1d2a40"
  mut: "#4a5464"
  board: "#f1f3f2"
  board-lo: "#e4e8e6"
  perf: "rgba(15, 23, 42, 0.085)"
  tag: "#fbfaf5"
  tag-edge: "#d8d4c7"
  rule: "#cdd1c9"
  window: "#f9faf8"
  white: "#ffffff"
  teal: "#0ea5a4"
  teal-ink: "#0a7271"
  indigo: "#4f46e5"
  yellow: "#ffc61a"
  yellow-soft: "#fff1bf"
  red: "#d2261b"
  red-ink: "#a91c13"
  steel: "#8a9099"
  steel-dk: "#4b525c"
  steel-lt: "#c8ccd1"
typography:
  display:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "4.25rem"
    fontWeight: 700
    lineHeight: 0.98
    letterSpacing: "-0.038em"
  headline:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.6rem"
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: "-0.032em"
  headline-step:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.45rem"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.4rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  amount:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.6rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.035em"
    fontFeature: '"tnum"'
  lead:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.3125rem"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.6
  field-value:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 500
    lineHeight: 1.4
  input:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: 1.4
  caption:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
  button:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.005em"
  nav:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 500
    lineHeight: 1
  label-band:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.14em"
  label-field:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.13em"
  stencil:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.18em"
  data:
    fontFamily: "IBM Plex Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.2
    fontFeature: '"tnum"'
  data-sm:
    fontFamily: "IBM Plex Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1
    fontFeature: '"tnum"'
  tag-number:
    fontFamily: "IBM Plex Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0.04em"
rounded:
  none: "0px"
  chip: "4px"
  focus: "6px"
  rail: "7px"
  window: "8px"
  button: "10px"
  tag-foot: "12px"
  lockbox: "16px"
  tag-crown: "26px"
spacing:
  gutter-min: "16px"
  gutter-max: "48px"
  section-min: "96px"
  section-max: "168px"
  wrap: "1200px"
  head-gap: "1.25rem"
  head-bottom-min: "48px"
  head-bottom-max: "80px"
  header: "64px"
  header-scrolled: "54px"
  hazard: "7px"
  perf-pitch: "22px"
  tag-pad: "24px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.white}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    height: "52px"
    padding: "0 1.4rem"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  button-line:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    height: "52px"
    padding: "0 1.4rem"
  button-small:
    rounded: "{rounded.window}"
    height: "40px"
    padding: "0 1rem"
  station:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
    typography: "{typography.nav}"
    height: "64px"
  lang-pressed:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.yellow}"
    rounded: "{rounded.focus}"
  tag:
    backgroundColor: "{colors.tag}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tag-crown}"
  tag-head:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.yellow}"
    typography: "{typography.label-band}"
    padding: "66px 24px 14px"
  tag-head-caution:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
  field-label:
    textColor: "{colors.mut}"
    typography: "{typography.label-field}"
  field-value:
    textColor: "{colors.ink}"
    typography: "{typography.field-value}"
  certificate:
    backgroundColor: "{colors.tag}"
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
  lockbox:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lockbox}"
    padding: "58px 16px 16px"
  stage-window:
    backgroundColor: "{colors.window}"
    textColor: "{colors.ink}"
    rounded: "{rounded.window}"
  chip:
    backgroundColor: "{colors.yellow-soft}"
    textColor: "{colors.ink}"
    typography: "{typography.data-sm}"
    rounded: "{rounded.chip}"
    padding: "4px 6px"
  check-pass:
    backgroundColor: "{colors.tag}"
    textColor: "{colors.ink-2}"
    typography: "{typography.data-sm}"
  check-fail:
    backgroundColor: "{colors.red}"
    textColor: "{colors.white}"
  check-na:
    backgroundColor: "{colors.board-lo}"
    textColor: "{colors.mut}"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.input}"
    rounded: "{rounded.none}"
    height: "46px"
    padding: "8px 2px"
  input-focus:
    backgroundColor: "rgba(255, 198, 26, 0.18)"
  pilot:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tag-foot}"
    padding: "24px 32px"
  price-amount:
    textColor: "{colors.ink}"
    typography: "{typography.amount}"
  race-bar-reference:
    backgroundColor: "#59606a"
    textColor: "{colors.white}"
    typography: "{typography.data}"
    rounded: "{rounded.window}"
    height: "46px"
  race-bar-ours:
    textColor: "{colors.white}"
    typography: "{typography.data}"
    rounded: "{rounded.window}"
    height: "46px"
  footer:
    backgroundColor: "{colors.ink}"
    textColor: "#c9d1dc"
---

# Design System: Solvarium public site

## Overview

**Creative North Star: "The Isolation Board"**

The page is a white-enamel lockout board in a plant room. Everything on it is hardware or card stock: a yellow station band with hazard tape across the top, a perforated board behind, card-stock tags hung by their grommets from padlocks and J-hooks on a steel rail, an isolation certificate on a stack of sheets, a yellow group lockbox with a hasp, and one braided steel cable that runs from the first padlock to the last. Content does not sit in cards; it hangs. The padlock is the Solvarium mark with a shackle, and the visitor's team holds the key.

Density is low and physical: few objects per viewport, each with weight, a punched hole, and something to hang from. Light only (`color-scheme: light`; there is no dark theme). Motion is physical too: tags swing on their grommets, the cable draws itself as the page scrolls, and exactly one moment is authored, a shackle snapping shut. The category default of a dark SaaS hero with a glowing product screenshot, a logo bar and three feature cards does not appear anywhere in the build.

The page proves its own privacy claim. Fonts, mascot and scripts are same-origin files, the footer and hero count third-party requests live from the browser's resource log, and the CSP (`default-src 'self'`, no `'unsafe-inline'`) means every style lives in `site.css` and every behaviour in `site.js`.

**Key Characteristics:**
- Four inks on enamel and card stock: ink, lock (teal to indigo), safety yellow, danger red.
- Everything hangs: tags from padlocks and hooks, hooks from a rail, the whole page from one cable.
- Space Grotesk for the printed parts of hardware, IBM Plex Sans for reading, IBM Plex Mono only for identifiers and measured values.
- Soft, downward, layered shadows for paper; 2px ink rims for hardware.
- One authored focal moment (the lock snaps shut); everything else is physics or a three-layer reveal.
- Zero third-party requests and no inline code, both enforced by `check.mjs` and `_headers`.

## Colors

Neutral enamel and warm card stock carrying four inks, each with one job.

### Primary
- **Station Yellow** (yellow): safety yellow. The station header band, caution tag heads, the group lockbox, the paid-pilot band, the hazard tape, text selection, the focus halo and the theme colour. It means "isolation hardware", not "click here".
- **Lock** (gradient, 135°: #0ea5a4 → #2f7fd0 at 55% → #4f46e5): Solvarium's own presence. The brand mark, the padlock bodies (lighter start #14b3b1), the small padlocks in the lockbox hasp, Skedy, the Solvarium benchmark bar and the Monte Carlo risk columns. The recommended price tag's head band uses a darkened lock (#0b7f86 → #3b4fd8) so white text holds 4.8:1.

### Secondary
- **Teal** (teal): a fill only. Non-critical activity bars, the live pulse dot, the DCMA pass tick, the text caret. It reads 2.9:1 on paper, so it never carries text.
- **Teal Ink** (teal-ink): the readable teal (5.5:1 on paper). Live values, success messages, the empty-hook title, the focused input underline.
- **Indigo** (indigo): one use, the signature pen stroke on the AI permit.

### Tertiary
- **Danger Red** (red) with **Red Ink** (red-ink): failure and zero float only. Critical-path bars, crew-over-limit histogram columns, a failed DCMA check, an invalid field's underline; red-ink (7.0:1 on paper) for error text.

### Neutral
- **Ink** (ink): text, tag head bands, primary buttons, the 2px rims on hardware, the footer ground. **Ink Hover** (ink-hover) is the primary button's hover only.
- **Ink 2** (ink-2): lead and body copy, 11.3:1 on board.
- **Muted** (mut): field labels, notes, evidence lines, fine print; 6.9:1 on board, 7.3:1 on paper.
- **Board** (board) and **Board Low** (board-lo): the enamel ground and its recessed wells (race tracks, N/A checks, the language switch). **Perforation** (perf) dots the board at a 22px pitch on alternating sections.
- **Tag Paper** (tag) and **Tag Edge** (tag-edge): warm card stock for every tag, the certificate and evidence cards; tag-edge draws the dashed tear line.
- **Rule** (rule): the 1.5px dividers between fields, rows, list items and FAQ entries.
- **Window** (window): the screen inside the lockbox that holds the demonstration Gantt.
- **Steel** (steel, steel-dk, steel-lt): hardware. Rail and dashed outlines, the cable core, the cable braid and unscheduled bars. Reference (competitor) race bars use a dark steel (#59606a).
- **White** (white): text on ink, red and the lock gradient.

### Named Rules
**The Four-Ink Rule.** Ink, lock, yellow and red are the only inks. Everything else is board, paper, rule or steel; a fifth hue needs a reason the world can explain.

**The Red Means Stop Rule.** Red marks failure or zero float and nothing else: never emphasis, price, urgency or decoration.

**The Lock Is Ours Rule.** The teal-to-indigo gradient marks Solvarium itself: the padlock, Skedy, our numbers, our recommended tier. Anything that is not ours stays steel.

**The Teal Speaks In Ink Rule.** Teal (#0ea5a4) is a fill. Any teal text uses teal-ink.

## Typography

**Display Font:** Space Grotesk (with ui-sans-serif, system-ui)
**Body Font:** IBM Plex Sans (with ui-sans-serif, system-ui)
**Label/Mono Font:** IBM Plex Mono 400 and 500 (with ui-monospace, SFMono-Regular, Menlo)

All three are the app's own OFL latin subsets, self-hosted in `assets/fonts/` with the licence beside them: Space Grotesk variable 300–700, Plex Sans variable 400–600, Plex Mono as two static files. `font-display: swap`; Space Grotesk and Plex Sans are preloaded.

**Character:** Space Grotesk is the lettering printed on hardware: tight and heavy for headlines, wide-tracked caps on bands and stencils. Plex Sans is the reading voice. Plex Mono is the stamp and the meter.

### Hierarchy
- **Display** (700, clamp(2.4rem, 1.3rem + 4.2vw, 4.25rem), 0.98, -0.038em): the H1 on the hero tag only.
- **Headline** (700, clamp(2rem, 1.15rem + 3.1vw, 3.6rem), 1.02, -0.032em, max 19ch, balanced): section H2s.
- **Headline Step** (700, clamp(1.6rem, 1.15rem + 1.5vw, 2.45rem), 1.04): engine step headings beside the lockbox.
- **Title** (600, clamp(1.2rem, 1.05rem + 0.5vw, 1.4rem), 1.2): H3s on tags, certificate rows, proof items; 1.0625rem on small tags.
- **Amount** (700, clamp(2rem, 1.6rem + 1.2vw, 2.6rem), 1, tabular): prices.
- **Lead** (Plex Sans 400, clamp(1.125rem, 1.05rem + 0.35vw, 1.3125rem), 1.55, max 60ch): under every section headline.
- **Body** (400, 1.0625rem, 1.6, max 64ch, `text-wrap: pretty`): running copy.
- **Field value** (500, 0.9375rem, 1.4) and **Input** (500, 1rem, 1.4): tag fields and form controls.
- **Caption** (400, 0.875rem): notes, evidence lines, certificate notes; fine print and legal at 0.8125rem.
- **Button** (Space Grotesk 600, 1rem, 1) and **Nav** (500, 0.9375rem).
- **Band label** (Space Grotesk 600, 0.75rem, 0.14em, uppercase): the words in a tag's head band.
- **Field label** (Space Grotesk 600, 0.6875rem, 0.13em, uppercase, muted): `dt`, form labels, certificate column heads, the demonstration-data label.
- **Stencil** (Space Grotesk 700, 0.75rem, 0.18em, uppercase): the lockbox plate.
- **Data** (Plex Mono 500, 0.875rem; small 0.6875rem; tabular): isolation points (IP-1), activity IDs, finish days, chart marks, race-bar values, the privacy meter. **Tag number** (Plex Mono 400, 0.75rem, 0.04em): "TAG 0001 · DO NOT REMOVE", "PTW-0142", "SOL-ISO-01".

### Named Rules
**The Printed Hardware Rule.** Wide-tracked caps appear only where hardware is printed: tag head bands, field labels, the lockbox stencil. A section headline never has a caps line above it.

**The Mono Is Data Rule.** Plex Mono only for identifiers and measured values, always with tabular figures. Headings, buttons and prose never use it.

**The Label Floor Rule.** 0.6875rem (11px) is the smallest text size in the system.

## Layout

- **Container:** `min(1200px, 100% - 2 × gutter)`, gutter clamp(16px, 4vw, 48px). Sections pad clamp(96px, 11vw, 168px) top and bottom. A section head is the H2 and its lead, 1.25rem apart, then clamp(48px, 6vw, 80px) to the content.
- **Board rhythm:** perforated board (hero, problem, permit, security, FAQ) alternates with plain board (isolation, engine, proof, pricing, final). The hero adds a soft white glow behind the padlock.
- **Hero:** one centred column: the padlock, the 760px hero tag hanging from it, Skedy at the tag's foot (beside it on wide screens, tucked at the top right below 1060px).
- **Hanging rows:** a 14px steel rail, then items hanging on J-hooks with staggered wire drops (problem 0/30/10/42/18/4px, pricing 26/0/12px). When a row wraps (hooks below 1020px, prices below 960px) drops and wires go and the tags sit level: 6 → 3 → 2 columns for hooks, 3 → 1 (max 520px) for prices.
- **Splits:** asymmetric two-column grids (steps 0.78 : stage 1.65; permit copy 1 : tag 1.15; security list 1.3 : tag 1; FAQ 1 : 1.5; final copy 1fr : form 620px) that stack between 860px and 1080px.
- **Engine:** a sticky two-column stage (top 64px, height 100svh − 64px) inside a scroll track of steps × 90svh + 30svh; step copy cross-fades in place. At 920px and below the stage comes first and the steps become a horizontal scroll-snap carousel of 86%-wide cards; the centred card sets the stage.
- **Stacking inside `main`:** section textures (−1) < cable (1) < content (2) < padlocks (4) < Skedy (5–6). Header 60.
- **Breakpoints** (desktop-first, max-width): 920px folds the nav and unsticks the engine; 720px is the phone layout (hero fields and tag heads stack, hero actions go full width). Others are local to one component.
- **Inside tags:** padding on even pixel values from 8px to 34px (fluid up to 48px on the hero tag); the head band's top padding (52–74px) leaves room for the punched hole and scales with the tag's pivot.
- **Two languages:** every container takes the Bahasa Indonesia string, which runs longer than the English. Only short mono stamps and labels are `nowrap`.
- `scroll-padding-top: 84px` clears the sticky header; `body` clips horizontal overflow.

## Elevation & Depth

Hybrid. Paper objects carry soft, layered shadows that fall downward: a hairline contact shadow, a mid shadow and a long ambient tail, all in ink at low alpha with negative spread so the shadow stays under the object. Hardware (lockbox, stage window, pilot band) is defined by a 2px ink rim drawn with box-shadow, plus a drop shadow when it hangs. Nothing glows and nothing floats on blur.

### Shadow Vocabulary
- **Tag** (`box-shadow: 0 1px 1px rgba(15,23,42,.06), 0 10px 22px -10px rgba(15,23,42,.28), 0 30px 46px -30px rgba(15,23,42,.32)`): every hanging tag and the certificate.
- **Tag, recommended** (`box-shadow: 0 1px 1px rgba(15,23,42,.06), 0 18px 32px -14px rgba(15,23,42,.38), 0 40px 60px -36px rgba(15,23,42,.4)`): the featured price tag hangs heavier.
- **Small** (`box-shadow: 0 1px 1px rgba(15,23,42,.06), 0 6px 12px -6px rgba(15,23,42,.22)`): evidence cards, DCMA check tags, the certificate's under-sheets, phone step cards, the pilot band.
- **Button** (`box-shadow: inset 0 1px 0 rgba(255,255,255,.08), 0 8px 16px -8px rgba(15,23,42,.55)`; hover `0 12px 20px -10px rgba(15,23,42,.6)`; pressed `0 3px 8px -4px rgba(15,23,42,.5)`).
- **Lockbox** (`box-shadow: inset 0 0 0 2px #0f172a, 0 26px 44px -26px rgba(15,23,42,.55), 0 10px 18px -12px rgba(15,23,42,.35)`).
- **Rail** (`box-shadow: 0 6px 10px -6px rgba(15,23,42,.45)`).
- **Ink rim** (`box-shadow: inset 0 0 0 2px #0f172a`, or `0 0 0 2px` outside the stage window; 1.5px on line buttons).
- **Recess** (`box-shadow: inset 0 2px 3px rgba(15,23,42,.12)`): the half-moon notches of a tear line.

### Named Rules
**The Hanging Weight Rule.** Depth is gravity. Shadows fall straight down, grow with the object's weight, and never offset sideways or glow.

**The Rim Not Border Rule.** Hardware edges are 2px ink rims drawn with box-shadow; paper edges are shadows. The only hard cast shadow is the cable's own (a 14% ink stroke offset 2px, 5px), part of the cable drawing.

## Shapes

- **Tag silhouette:** crown corners chamfered (26px with `corner-shape: bevel`; browsers without it show a 26px round), foot corners 12px round. A 9px hole is masked through the paper at the pivot (26–34px from the top, centred) and a steel grommet ring (#9aa1aa, 9.5–13.6px) sits over it. The paper carries a faint woven texture.
- **Tear line:** a 2px dashed tag-edge rule with two 22px half-moon notches, board-coloured and recessed. The stub below it holds the tag's actions.
- **Hazard tape:** stripes at −45°, 9px ink and 9px yellow, 7px tall under the station band (4px once scrolled) and on top of the footer with the colours swapped.
- **Rail and hooks:** a 14px steel bar (7px radius); J-hooks drawn as a 3.5px steel stroke with a round cap, wires 3.5px wide.
- **Padlock:** the Solvarium mark (64-unit square, radius 15, three stepping white bars and a milestone dot) under a 13-unit steel shackle (#6b727b).
- **Lockbox:** a 16px yellow box (14px on phones) with an ink rim and a hasp strip of seven slots on an ink plate.
- **Small radii:** buttons 10px (small 8px), certificate and evidence cards 10px, pilot band and step cards 12px, stage window and race tracks 8px, chips and Gantt bars 4px, milestones a 12px diamond (2px radius, turned 45°). Inputs have no box: a 1.5px ink underline, radius 0. DCMA checks are miniature tags (9px chamfered crown, 4px foot, a punched dot).

## Components

### Buttons
- **Shape:** 10px corners, min-height 52px, padding 0 1.4rem, Space Grotesk 600 1rem; an optional 18px icon leads with a 0.6rem gap.
- **Primary:** ink with white text and the button shadow. Hover lifts 1px onto ink-hover with a deeper shadow; pressed sinks 1px. Transform 160ms, colour and shadow 220ms, ease-out.
- **Line:** transparent with ink text and a 1.5px ink rim; hover adds a 5% ink wash.
- **Small:** 40px high, 8px corners (the header CTA, hidden at 920px and below).
- **Busy / disabled:** opacity 0.6, progress cursor, no lift.

### Navigation (the station band)
A sticky yellow band, 64px tall, 54px once scrolled; the hazard tape below shrinks from 7px to 4px (260ms). Brand: the 30px mark and "Solvarium" in Space Grotesk 700 1.25rem. Links in Space Grotesk 500 with a 2px ink underline that grows from the left on hover and for the current section (`aria-current`). Language switch: a 10% ink well with EN / ID buttons; the pressed one is ink with yellow text (`aria-pressed`). At 920px and below the links fold into a yellow panel under the tape (fade and 6px drop, 180/220ms) behind a menu button with `aria-expanded`; Escape closes it and returns focus. The privacy page reuses the band with the brand alone.

### Tags (signature component)
Card stock in the tag silhouette with an ink head band (band label left in yellow; a mono tag number or a white sub-label right), a body, and an optional tear-off stub. Head variants: **ink** (default), **caution** (yellow band, ink text: the "uncontrolled copy" tags) and **lock** (darkened lock gradient, white text: the recommended price tier only). Body fields are a `dl`: field label over field value, each topped by a 1.5px rule. The hero tag, problem tags, the permit, "What we don't claim", price tags, the form and the privacy notice are all tags.

### Rails and hooks
The problem and pricing sections hang their tags from J-hooks on a steel rail with staggered wires. One hook is empty: a dashed steel outline of a tag (2px dashes) holds Skedy thinking and the Solvarium answer, so the absence carries the point.

### Isolation certificate
A 10px paper sheet on two rotated under-sheets (yellow-soft at −1.4°, #f3f1e8 at +0.8°). Top strip: band-label title and mono certificate number over a 2px ink rule. A four-column table (point 56px, isolation, method, key holder) with mono IP-n points, titles led by a 26px icon and an optional yellow-soft chip ("pre-release"). The sign-off strip has a 12% yellow wash, a 2px ink rule above, and signature lines on 1.5px ink underlines. At 860px and below the rows stack and the column label moves inline.

### Group lockbox (the engine stage)
The yellow lockbox with its lid strip: an ink hasp plate of seven slots, and each engine step drops one more gradient padlock into the next slot (opacity and a 7px drop, 260/420ms), so the hasp fills as the story advances; the stencil "Group lockbox · engine inside" sits at the right. Inside, the stage window (2px ink ring) holds an outlined demonstration-data label, a mono finish value on a yellow-soft chip, the Gantt (teal bars, red critical bars, steel float whiskers, ink diamond milestones, a dashed ink finish line and a steel struck-through ghost line), and an under-panel that swaps between the crew histogram (steel-lt columns, red above the dashed ink limit), fourteen DCMA check tags (paper with a teal tick; red with a white cross on failure; board-lo with a dash for N/A) and the risk histogram (lock columns with ink P50 / P80 markers). Caption below the window: "Nothing in this box talks to the internet." and a mono step count.

### Permit to work
A tag carrying a `dl` of the proposed change, a mini Gantt in a white well with a 1.5px rule border, and a tear stub with the signature line: when the visitor signs, an indigo pen stroke draws itself (1100ms). Actions: Sign (primary), Reject and Undo (line). The status line is a polite live region and turns teal-ink when signed. Skedy (plan pose) stands at the tag's side and cheers for 2.6s on a signature.

### Race bars (proof)
Board-lo tracks 46px high with 8px corners; bars grow from the left with a white mono day count at the end. Reference products are dark steel, Solvarium is the lock gradient, and a dashed ink marker shows the best known value. Each value is repeated in screen-reader text. An evidence card follows every claim: paper, small shadow, an evidence icon and a caption.

### Price tags
Three tags hang from the rail; the middle one is wider (1.08fr), hangs heavier and carries the lock head. Body: the amount, a muted unit, the rupiah line, a tick list, and a full-width button at the foot. Below the row, the pilot band (yellow, ink rim, 12px) carries its own primary button, then the fine print.

### FAQ
Native `details` under a 2px ink rule, 1.5px rules between items. The summary is Space Grotesk 600 1.0625rem with an SVG plus that turns 45° into a cross when open (260ms); the answer drops 6px into place (320ms, motion only).

### Inputs and the form tag
The demo form is itself a tag ("TAG ____ · YOURS") hanging from the final padlock. Each field is a field label over an underline-only control (min 46px, 1.5px ink underline, Plex Sans 500 1rem); selects draw their chevron in CSS. **Focus:** no outline; an 18% yellow wash and a teal-ink underline. **Error:** red underline, red-ink message (0.8125rem) below, `aria-invalid` and `aria-describedby` set, focus moved to the first bad field, and a summary in a polite status line (red-ink on failure, teal-ink when sent). The consent checkbox uses ink as its accent colour. The submit button fills the tear stub. A tag never swings while a field inside it has focus.

### Icons
Inline SVG symbols on a 24-unit grid, 1.75 stroke (1.9–2 for tick, cross, arrow and plus), round caps and joins, `currentColor`, 16–26px. Always `aria-hidden` beside a text label.

### Skedy
The mascot, built from the mark: a lock-gradient body, a dark screen face with glowing eyes, a white hard hat and an antenna gem. One same-origin SVG, fetched once and cloned per placement; its own `<style>` is stripped (the CSP would block it) and `skedy.css` carries the pivots and poses. Always `aria-hidden`; the page works without it. One pose class each: **pose-key** (hero: holds the yellow lockout key up), **pose-think** (the empty hook), **pose-plan** (permit: clipboard), **pose-secure** (security: shield), **pose-wave** (final section), **pose-cheer** (transient: 2.6s after a signature, 3.2s after the form is sent); no class is idle, and `no-helmet` drops the hat. Idle motion is a 4px float, a blink and a gem glow; pose motion runs only under `prefers-reduced-motion: no-preference`. The hat's orange band and the pink cheeks belong to the mascot asset, not the page palette.

### Footer
Ink ground under yellow-and-ink hazard tape, three columns, a mono privacy meter (cookies, third-party requests, trackers, counted live, numbers in yellow) and legal lines in a light steel (#a3adbb).

### Motion
- **Easing:** ease-out `cubic-bezier(0.16, 1, 0.3, 1)` for almost everything; ease-in `cubic-bezier(0.55, 0, 1, 0.45)` for the falling shackle; ease-in-out `cubic-bezier(0.65, 0, 0.35, 1)` for Gantt bars and the signature.
- **The lock snaps shut (the one authored moment):** on load the hero shackle is held 26px open, falls on ease-in at 70% of 1350ms, overshoots 2px and seats; the mark's bars slide in (700ms, 90ms apart) and the milestone dot pops (0 → 1.25 → 1). At 1160ms the lock jolts 3px, the hero tag swings, and the cable pays out its first 260px over 900ms. The final padlock stays open until the form is sent, then its shackle drops (260ms ease-in), the form tag swings and Skedy cheers.
- **The cable:** one SVG path computed from layout, from the hero padlock along the left gutter through each anchored object (rails, certificate, lockbox, race, permit) to the final padlock. Three strokes: a 7px shadow, a 5.5px steel-dk core and a 2px steel-lt braid dashed 3/4. A mask reveals it to the point level with 82% of the viewport height as the page scrolls.
- **Tag swing:** a damped pendulum about the grommet (stiffness 26 / 46, damping 3.6 / 4.4, limit 1.4° / 4.5° for tags wider / narrower than 480px), driven by scroll speed and by a pointer entering from either side; it settles to rest.
- **Reveal:** three layers per section, ground (l1), colour (l2), key ink (l3): a fade and 16px rise over 620/760ms, 90ms apart, the last layer also clearing a 4px blur. Once per section, at 12% visibility.
- **Data:** Gantt bars 900ms; race bars 1400ms with a quartic count-up, 160ms apart; step copy cross-fades 420/520ms; the live dot pulses every 2.4s.
- **Reduced motion:** the `motion` class is never set, so every final state shows: the hero lock shut, the cable fully drawn, tags still, sections visible, race bars and counts complete, Skedy in still poses. Animations collapse to 0.01ms; stage data transitions shorten to 180ms because they carry information.

### States and accessibility
- **Focus:** `:focus-visible` draws a 2.5px ink outline at 3px offset (6px radius) and a 7px yellow halo; buttons keep their own shadow and show the outline alone; form fields use the wash and underline instead.
- **Hidden:** `[hidden]` is always `display: none`.
- **Without JavaScript:** all copy is visible, the engine steps read as a list (the stage is hidden), and the form falls back to native validation. Script adds `.js` and, when motion is allowed, `.motion`.
- **Semantics:** a skip link, labelled sections, decorative SVG hidden, the stage as `role="img"` with a full description, race values in screen-reader text, the phone step carousel as a focusable labelled region, live regions for permit and form status, `lang` on the language buttons, and a print stylesheet that drops the header and cable and unstacks the steps.
- **Targets:** buttons 52px (small 40px), fields 46px.

## Do's and Don'ts

### Do:
- **Do** hang new content: a tag from a padlock or a hook on the rail, with a grommet hole at its pivot, an ink or caution head band, and a tear-off stub for its action.
- **Do** keep to the four inks; every other surface is board, tag paper, rule or steel.
- **Do** reserve red for failure or zero float, and pair it with text or screen-reader text so colour is never the only signal.
- **Do** use teal-ink (#0a7271) for teal text; teal (#0ea5a4) is a fill.
- **Do** set identifiers and measured values in Plex Mono with tabular figures, and nothing else.
- **Do** give every claim an evidence card (tag paper, small shadow, evidence icon, caption).
- **Do** put decorative motion behind the `.motion` class and render the final state without it; keep every word visible without JavaScript.
- **Do** keep every request same-origin and run `node site/check.mjs` before each commit that touches `site/`.
- **Do** keep styles in `site.css`; set runtime values through CSS custom properties from script (`el.style.setProperty('--s', n)`) or the Web Animations API.
- **Do** fit the Bahasa Indonesia string in every container you add.

### Don't:
- **Don't** add a second authored focal moment; the shackle snap is the only one. New motion is physics (swing, cable) or the three-layer reveal.
- **Don't** use zero-blur offset shadows on tags, cards or buttons; shadows fall softly straight down.
- **Don't** put a caps line above a section headline; tracked caps belong on tag bands, field labels and stencils.
- **Don't** use the lock gradient for decoration or for anything that is not Solvarium's.
- **Don't** add `style=""` attributes, `<style>` blocks, inline `<script>` or `on*` handlers; the CSP blocks them and `check.mjs` fails.
- **Don't** load anything from another origin (fonts, images, icons, analytics, embeds); the page shows its third-party request count live and it must stay 0.
- **Don't** set text below 0.6875rem (11px).
- **Don't** use Skedy's hat orange or cheek pink on page surfaces.
