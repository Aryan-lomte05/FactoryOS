# Design

> **Cost, traced.**

## The metaphor

A **foundry floor at night.** Surfaces are graphite. Cost is molten copper while it is still moving
and pale ingot once it has set. Every rupee can be traced back to where it came from, and the
interface's job is to make that traceability feel like an affordance rather than a claim.

One metaphor, driving every decision. The palette, the type, the motion and the landing page's 3D
bench are all the same idea stated in different materials.

---

## Two modes

| | |
|---|---|
| **Editorial** | the landing page. Serif asides, a huge display headline, scroll-pinned 3D, generous space. One story, told once. |
| **Instrumental** | the console. Dense tables, mono figures, a grouped rail, numbered sections. Nothing decorative competes with data. |

They share tokens and type but not layout.

---

## Colour

```css
--bg:         #06070a    /* graphite — a machine shop after hours */
--panel:      #0e1014
--raised:     #16181e
--line:       rgba(255,255,255,.075)

--accent:     #e2763c    /* molten copper — cost in motion */
--ingot:      #d9c08a    /* cost that has set — a finished figure */

--fav:        #3fb863    /* Favourable */
--adv:        #ef4444    /* Adverse   */
```

### Two rules the token file exists to enforce

**One accent.** Copper means cost. Nothing else is copper — not a focus ring, not a brand flourish,
not a decorative gradient. When the eye finds copper it has found a figure or a control that acts on
one.

**Verdict colours are data, never decoration.** Ledger green and signal red carry exactly one
meaning: *the engine has reached a verdict about your factory.* A variance's direction, a profit or
a loss, a department over capacity, overhead under-absorbed, a check that failed.

Never on a button. Never on a hover state. Never on a border. Never on a success toast. The moment
green also means "save succeeded", green stops meaning anything on a screen full of numbers — and
this is a screen full of numbers.

The test for any new use: *did the engine decide this, or did a designer?* If a designer decided it,
it is not green.

### The element palette

Used only where cost is broken into its elements — the flow view, chart legends, the assembling cost
sheet:

```css
--el-material: #c98a4b    --el-labour: #6ba3d6    --el-overhead: #a98ad6
--el-admin:    #79a89b    --el-selling: #cf7fa6
```

---

## Type

| Face | Role |
|---|---|
| **Archivo** (variable, `wdth 125`) | display — statements, screen titles, the hero |
| **Instrument Serif** | the ledger voice — asides, the landing's punch lines |
| **Geist Sans** | the interface |
| **JetBrains Mono** | **every number**, plus labels and eyebrows |

### Numbers get their own face, and it is not negotiable

```css
.num {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-variant-ligatures: none;
  text-align: right;
}
```

- **Tabular figures** so a column of rupees lines up on the decimal point and a figure that changes
  does not jitter the layout beneath it.
- **Ligatures off** because JetBrains Mono would otherwise render `<=` and `!=` as single glyphs,
  silently misquoting a formula printed verbatim from the engine.
- **Right-aligned** because that is how a ledger is read.

### Indian digit grouping

`₹10,85,000`, not `₹1,085,000`. The cost sheets this is built from are written that way, and a
rupee figure in Western grouping reads as a foreign document.

---

## The affordance that cannot lie

```css
.fig:not(.fig-flat)::after { /* a hairline under the figure */ }
.fig-flat                  { cursor: default; }
```

A figure that has a derivation gets a hairline underneath — the signal that it is a door. A figure
with nothing behind it does not get one, and is not clickable.

Because the engine hands the component a `Traced`, the component *knows* which it is. The affordance
cannot drift out of sync with the behaviour, because both are read from the same object.

---

## Structure

**Numbered sections.** `01 · MATERIALS → DEPARTMENTS → PRODUCTS → SALES`. Mono, uppercase, wide
letter-spacing, with a copper ordinal and a rule trailing off to the right. Screens are chapters in
one argument, not a pile of tools.

**The rail is grouped by the work, not the syllabus:**

```
BUILD     Cost flow · Product master · Overheads
REPORT    Cost sheet · Break-even
CONTROL   Variances · Scenarios
ASSURE    Proof · Foreman
```

A plant manager does not think in modules.

**The active screen is marked by a copper rule at the left edge**, not a filled block — the rail
should stay quiet beside dense data.

**The status bar states what the machine is**, unasked: `Engine local · offline ready` and
`79/79 checks green`. That second figure is *counted at render*, not written down — a hand-typed
number on the one screen claiming to be exact would drift the moment a case was added. It already
had.

**The verdict banner** — one word, a ghosted outline echo of the same word behind it, the evidence
alongside. Borrowed from the firewall verdict in [SentryNet](https://github.com/Aryan-lomte05) and
Black Box, and it earns its place on the Proof screen, which is the screen that has to land hardest.

---

## Motion

```css
--ease-out:    cubic-bezier(0.22, 1, 0.36, 1);
--ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
--t-fast: 140ms;  --t-base: 260ms;  --t-slow: 560ms;
```

Two easings and three durations. A change of pace is a one-line change, not a search.

**Lenis** carries the landing's scroll; **GSAP ScrollTrigger** pins the assembly section; **three.js**
renders the bench. All of it is decoration, and all of it is disposable:

- No WebGL → `Bench3D` renders nothing and the page reads identically.
- `prefers-reduced-motion` → Lenis never initialises, the grain and the furnace glow stop, and every
  transition drops to 0.01ms.

**Above-the-fold content never depends on JavaScript.** The hero enters by CSS keyframes, not GSAP.
An entrance written in JavaScript starts at `opacity: 0` and relies on a library having loaded and a
frame loop running to reach `1`; if either fails, the headline is simply invisible. A keyframe
animation cannot fail that way — the browser applies its final state regardless.

That was not foresight. A headless screenshot caught the hero mid-fade, which made the failure mode
obvious.

---

## Atmosphere

Three layers, all decoration, none carrying data:

- **The furnace glow** — a slow copper radial from the top right, like the open door of a furnace, drifting over 28 seconds.
- **The dot lattice** — a 24px grid, masked to fade out before it can compete with the data.
- **Film grain** — fixed, animated SVG noise at 5% opacity, so flat graphite reads as a surface with tooth rather than as empty canvas.

---

## Lineage

The console idiom is inherited from earlier work in the same house — the near-black surfaces, the
single accent, the numbered eyebrows, the grouped rail, the grain and the verdict banner all come
from [Synapse](https://github.com/Aryan-lomte05) and Black Box. The editorial mode — serif headlines,
scroll-pinned 3D, a plate counter — comes from kiaar and the AgriTech site.

What is new here is the metaphor and the law. Copper-as-cost is FactoryOS's own, and so is the rule
that every figure opens.
