# Design

> **Cost, traced.**

## The metaphor

A **duplicate book** — the voucher and challan books every Indian factory office still keeps, where
the original is written over a sheet of carbon and the copy underneath carries the same figures,
traced.

It is the right metaphor because it is literally what the product does. A carbon copy is a figure
that can prove where it came from. Lifting the top sheet to check the copy underneath is exactly the
gesture of clicking a number to see its derivation. The interface does not have to argue for
traceability; the object it imitates already is traceable.

> Design, front-end and engine by [**@Aryan-lomte05**](https://github.com/Aryan-lomte05).

## Two modes

| | |
|---|---|
| **The voucher** | the landing page. One cost voucher on a book board, the corner lifting to show the working. Big condensed display type, generous paper. |
| **The form** | the console. Ruled tables, numbered sections, mono figures, a dense rail. Nothing decorative competes with data. |

They share tokens and type but not layout.

---

## Three inks

Every colour in the product is one of three inks, and each one means something.

```css
/* 1. Press black — the printed form: rules, headings, labels, figures */
--text:        #24201a   --text-strong: #0f0d09
--muted:       #554e42   --faint:       #6e6657

/* 2. Carbon violet — the trace, and nothing else */
--accent:      #3430a6   --accent-wash: rgba(52, 48, 166, 0.075)

/* 3. Stamp inks — engine verdicts only */
--fav:         #19733f   --adv:         #bf2a20

/* paper */
--bg:          #e9e3d5   --panel:       #fbf8f1   --copy: #f3e3dc
```

### The two rules the token file exists to enforce

**Carbon is the trace.** Anything you can open to see where it came from is in carbon violet, and
nothing else is. Not a focus ring, not a brand flourish, not a heading. When the eye finds carbon it
has found a figure that will explain itself.

**Stamp inks are verdicts, never decoration.** Green and red carry exactly one meaning: *the engine
has reached a verdict about your factory.* A variance's direction, a profit or a loss, a department
over capacity, a check that failed.

Never on a button. Never on a hover state. Never on a border. Never on a success toast. The moment
green also means "save succeeded", green stops meaning anything on a screen full of numbers — and
this is a screen full of numbers.

The test for any new use: *did the engine decide this, or did a designer?* If a designer decided it,
it is not a stamp ink.

### The element palette

Printers' inks, used only where cost is broken into its elements — the flow view, chart legends, the
voucher's rules:

```css
--el-material: #a4532b   --el-labour:  #2c678c   --el-overhead: #6f7a26
--el-admin:    #3f7a6c   --el-selling: #94466f
```

---

## Type

| Face | Role |
|---|---|
| **Bricolage Grotesque** | display — a condensed grotesque, the voice of a printed form heading |
| **Schibsted Grotesk** | the interface, a newspaper grotesque |
| **Spline Sans Mono** | **every number**, plus labels and references |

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
- **Ligatures off** because a mono face would otherwise render `<=` and `!=` as single glyphs,
  silently misquoting a formula printed verbatim from the engine.
- **Right-aligned** because that is how a ledger is read.

### Indian digit grouping

`₹10,85,000`, not `₹1,085,000`. The cost sheets this is built from are written that way, and a
rupee figure in Western grouping reads as a foreign document.

---

## The affordance that cannot lie

A traceable figure carries a **dotted carbon rule** beneath it — the line along which a copy tears
away. A figure with nothing behind it has no rule and is not clickable.

Because the engine hands the component a `Traced`, the component *knows* which it is. The affordance
cannot drift out of sync with the behaviour, because both are read from the same object.

Opening one produces a **carbon slip**: pink duplicate paper, the working written through in carbon,
each step numbered in a ruled margin like the lines of a voucher. It is rendered in a layer above
the page and anchored to the figure, so a number deep inside a scrolling table is never clipped.

### Figures travel

When a figure changes because an input upstream moved, it does not snap. It settles over about half
a second and is pressed in carbon while it moves. That is the chain made visible: change the teak
price and watch every figure downstream of it travel.

Disabled entirely under `prefers-reduced-motion`.

---

## Structure

**Numbered sections.** The rail numbers every screen `01`–`10`, and a breadcrumb names the group.
Screens are chapters in one argument, not a pile of tools.

**The rail is grouped by the work, not the syllabus:**

```
BUILD     Cost flow · Product master · Overheads
REPORT    Cost sheet · Break-even
CONTROL   Variances · Scenarios
ASSURE    Foreman · Syllabus · Proof
```

A plant manager does not think in modules.

**The status bar states what the machine is**, unasked: `Engine local · offline ready` and
`108/108 checks green`. That figure is *counted at render*, not written down — a hand-typed number on
the one product claiming to be exact would drift the moment a case was added. It already had, once.

**A rubber stamp for a verdict.** `PASS` on the Proof screen and `108/108 CHECKS PASS` on the landing
voucher are stamped, slightly askew, in stamp green. Both read their numbers from the live proof
suite.

**Command palette** on `Ctrl K` — the console is a desk tool, and a desk tool should not require the
mouse.

---

## Motion

```css
--ease-out: cubic-bezier(0.16, 1, 0.3, 1);   /* exponential: fast away, soft landing */
--t-fast: 140ms;  --t-base: 240ms;  --t-slow: 620ms;
```

One easing for anything that arrives, three durations. A change of pace is a one-line change.

The carbon slip opens by `clip-path` from the top down — the way pressure transfers through a sheet.

**Above-the-fold content never depends on JavaScript.** The hero enters by CSS keyframes. An
entrance written in JavaScript starts at `opacity: 0` and relies on a library having loaded to reach
`1`; if either fails, the headline is simply invisible. A keyframe animation has a final state the
browser applies regardless.

That was not foresight — a headless screenshot caught the hero mid-fade, which made the failure mode
obvious.

---

## Why it went light

The first build was the opposite: a dark foundry floor, graphite and molten copper. It looked good
and it was wrong for three reasons.

**The room.** This is demonstrated on a projector in a lit room. Low-contrast darks that are elegant
on a monitor vanish on a wall.

**The subject.** Cost accounting is paper. The artefacts are vouchers, challans, cost sheets, ruled
columns. A dark console borrowed its look from security tooling; the duplicate book borrows it from
the thing the product is actually about.

**The gesture.** A hairline under a figure says "this is interactive". A dotted carbon rule says
"lift this" — which is the specific thing the product wants you to do.

The colour law survived the change unaltered, which is the part that mattered. Copper became carbon,
and the rule about stamp inks reads the same in both token files.
