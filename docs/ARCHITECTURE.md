# Architecture

<img src="images/architecture.svg" alt="FactoryOS architecture" width="100%">

## The shape

```
packages/engine     pure TypeScript — no dependencies, no I/O, no state
packages/proof      the textbook problems as factory models
packages/foreman    the AI layer, kept away from the arithmetic
apps/web            React 19 + Vite + TypeScript strict
apps/desktop        Electron, loading the same bundle
api/                one edge function holding the Groq key server side
```

**Dependencies point inward only.** The engine does not import from the UI, does not know the UI
exists, and could be published as a library tomorrow without changing a line. Foreman imports the
engine but cannot produce a figure the engine did not compute. The UI imports both.

---

## Why the engine is pure

The engine has no dependencies, performs no I/O, reads no clock and holds no state. Every exported
function is a function of its arguments alone.

That is a constraint, and it buys four things:

**A scenario is a copy.** `runPlant(modifiedFactory, plan)` is the whole scenario mechanism. There is
no "scenario mode", no snapshot/restore, no dirty-checking. The comparison between base and scenario
is exact because both are complete calculations, not one calculation and a delta.

**A test is a function call.** No fixtures to tear down, no mocks, nothing async. Which is why the
proof suite can run *live in the browser* on the Proof screen — the same array that drives Vitest.
A case cannot pass in one and fail in the other because there is only one definition of it.

**There is nowhere for a bug to hide.** Given the same factory, every figure is reproducible. A
wrong number is a wrong function, not a stale cache or an ordering problem.

**The AI cannot lie about a number.** Foreman's tools *are* engine calls. The model picks which one;
it never supplies a value.

---

## `Traced`: the type that enforces the product's law

```ts
interface Traced {
  readonly value:    number;
  readonly label:    string;
  readonly unit:     Unit;
  readonly formula?: string;             // "Prime cost + Factory overhead"
  readonly inputs:   readonly Traced[];  // the figures that fed it
  readonly source?:  SourceRef;          // at a leaf: the record it came from
  readonly verdict?: Verdict;            // F / A, on variances only
  readonly cite?:    string;             // module and slide
}
```

Every function the engine exports returns `Traced`, never a bare `number`. Figures are built with
combinators that keep their operands:

```ts
sum('Prime cost', 'INR', [materialCost, labourCost])
product('Teak', 'INR', qty, rate)
quotient('Absorption rate', 'INR/hour', overhead, hours)
```

so the trace tree builds itself as a side effect of doing the arithmetic. There is no separate
bookkeeping step that could be forgotten.

**The consequence:** the UI's `<Figure of={...}>` component takes a `Traced` and renders a button
that opens its derivation. "Click any number to see where it came from" is not a feature that was
implemented screen by screen — it is the only way a number *can* be rendered, because there is no
other type to render.

Three queries fall out for free:

```ts
explain(t)                       // the derivation as text — used by Foreman's citations
sources(t)                       // every input record this figure depends on
dependsOn(t, 'bom', 'BOM-1')     // would changing this input move this figure?
```

---

## Validation: refusing rather than guessing

The moment a user can type their own factory in, the engine stops being able to assume its inputs
are sane. `validateFactory()` runs before anything is computed and reports in the words a cost
accountant would use.

Three severities, and the distinction matters:

| | |
|---|---|
| **error** | the engine cannot produce a correct answer — blocks calculation |
| **warning** | it will answer, but probably not what was meant |
| **notice** | the input is internally inconsistent in a way worth seeing |

That last one earns its place. `crossCheckTotals()` compares a *stated* total against the sum of its
own column, because a total that disagrees with its parts is the single most common transcription
error — and it is exactly the mistake on slide 47 of the source material, where the total value of
machinery reads ₹10,00,000 while the three departments sum to ₹1,00,000.

It is a notice rather than an error: the calculation still runs on the column, which is what the
textbook's own answer does.

---

## Derived state is never stored

```ts
export function useStandardCost(productId?: string | null): Derived<StandardCost> {
  return useMemo(() => attempt(() => standardCostOf(factory, id, runOverheads(factory))), [factory, id]);
}
```

Every figure on every screen recomputes from the factory on render. Nothing derived is persisted,
cached across sessions, or kept in a store.

A cached figure is a figure that can contradict its own inputs. On a costing screen that is not a
performance trade-off, it is a correctness bug waiting for the one render where invalidation was
missed — and the user would have no way to tell.

The engine is fast enough that this costs nothing: a 40-department plant with a dense 8-way
reciprocal service system and a 200-line product solves in under half a second.

Each hook returns a result **or** an error, never a half-built object. An invalid factory is a normal
state in an editor — the user is mid-edit — so a screen renders the error in place rather than
crashing the console.

---

## Foreman: the model does not do arithmetic

```
routeTopic(question)      keywords → a topic. Instant, free, offline, right most of the time.
collectFacts(topic, ctx)  run the engine. These are the only numbers that exist.
generate(q, facts, opts)  the model writes prose over figures it is handed.
```

The system prompt forbids arithmetic explicitly, and the user prompt contains a `FIGURES` block the
model is told to quote exactly and not extend. The UI then renders those same figures *beneath* the
answer — which is the only way to make the claim checkable rather than merely stated.

This is not stylistic caution. A language model asked to divide 13,680 by 1,000 is usually right and
occasionally wrong. Separating *which calculation* from *the calculation* means the arithmetic is as
reliable as the test suite, and only the wording is generated.

### Falling back rather than failing

```
groq     → ollama → offline
ollama   → groq   → offline
offline
```

The offline provider composes the engine's own observations into prose. It is the **floor**, not a
degraded mode: because every number already comes from the engine and every topic already carries
plain sentences describing it, an answer written with no model at all is still correct and still
cites its figures. It is merely less fluent.

The demo happens in a room with no Wi-Fi. A feature that fails there is worse than one that was never
promised.

### Where the key lives

| | |
|---|---|
| **Desktop / offline** | the user's own key in their browser, sent straight to Groq |
| **Deployed site** | no key in the bundle; requests go through `/api/foreman`, which holds it server side |

A key the browser can read is a key every visitor can read. The relay also allow-lists models and
caps request size, because an open `model` field is an open wallet.

---

## The UI

React 19 + Vite + TypeScript with `strict`, `noUncheckedIndexedAccess` and
`exactOptionalPropertyTypes`.

**Hash routing.** The Electron build and a `file://` demo have no server to rewrite paths, and the
demo must survive being opened from disk.

**localStorage, deliberately.** A saved factory must survive a refresh without a server being
involved. Every read and write is wrapped, because storage can be unavailable in a private window or
with site data blocked, and the app must still open.

**`NumberInput` keeps raw text while focused** and commits a parsed number only on blur or Enter.
The naive controlled number input fights the user: parse on every keystroke and `1.` or `-` or an
empty box becomes `0` or `NaN` mid-typing and the cursor jumps. This is how a spreadsheet behaves.

**Import is untrusted input.** A `.factoryos.json` file may be hand-edited, from an older build, or
not a factory at all. It is parsed defensively and then run through the same validator the editor
uses, so a bad file is reported in the same words as a bad edit.

---

## Testing

```
packages/proof/test/proof.test.ts     every textbook problem — generated from runProofs()
packages/engine/test/general.test.ts  what no slide exercise covers
```

The second file is where the engine is pushed past its source material: sub-assembly trees and cycle
refusal, scrap grossing, every class of validation error, multi-product capacity and mix break-even,
and a scale test — 40 departments, 8 mutually-serving service departments, a 200-line product.

```
 Test Files  2 passed (2)
      Tests  106 passed (106)
```

### A defect the tests actually caught

The mix break-even test failed by ₹2.29. Not a wrong expectation — a real rounding defect: break-even
*unit counts* were being published at two decimals and then multiplied by a selling price, so
71.4285 became 71.43 and the error landed in revenue as rupees.

The fix was to the rounding discipline, not the test: a quantity that other figures multiply is
carried at working precision and rounded only for display.

---

## Visual verification

The screens in `docs/images/` are real screenshots, captured from the production build in headless
Chrome rather than drawn. Doing that caught five things inspection had not:

1. The landing hero's second line never received its accent colour — `br + *` cannot match a text node.
2. The rail's check count was hand-typed and already stale.
3. Section eyebrows wrapped around their trailing rule.
4. The hero's entrance depended on GSAP running at all; if it failed, the headline stayed invisible. It now enters in CSS, which has a final state the browser applies regardless.
5. Foreman scrolled the window to its bottom anchor on mount, pushing its own heading off screen.

None of these would have surfaced from reading the code.
