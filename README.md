<div align="center">

# FactoryOS

### Cost, traced.

**A cost accounting system for a manufacturing plant.** Bill of materials in; standard cost, overhead
absorption, cost sheet, break-even and variance forensics out — and every figure on screen opens to
show the formula and the inputs that produced it.

[![tests](https://img.shields.io/badge/tests-106%20passing-3fb863?style=flat-square&labelColor=0e1014)](#proof-it-reproduces-the-textbook)
[![proof](https://img.shields.io/badge/textbook%20problems-14%20reproduced-d9c08a?style=flat-square&labelColor=0e1014)](#proof-it-reproduces-the-textbook)
[![engine](https://img.shields.io/badge/engine-zero%20dependencies-e2763c?style=flat-square&labelColor=0e1014)](#architecture)
[![typescript](https://img.shields.io/badge/TypeScript-strict-60a5fa?style=flat-square&labelColor=0e1014)](#architecture)
[![offline](https://img.shields.io/badge/runs-fully%20offline-a6a39e?style=flat-square&labelColor=0e1014)](#running-it)

<img src="docs/images/landing.png" alt="The FactoryOS landing page: Cost, traced." width="100%">

</div>

---

## The problem

Every factory knows what it spent. Almost none can say, line by line, **why**.

The number on a cost sheet is the end of a long chain — a rent bill apportioned on floor area, split
across departments, divided by budgeted hours, multiplied by the minutes a product spends on a
machine. By the time it reaches the sheet, nobody can say where it came from. So when cost moves,
the argument about why is settled by whoever is most senior in the room.

FactoryOS makes that chain visible and keeps it honest.

---

## The one rule

**No number is a dead end.**

The engine never returns a bare `number`. It returns a figure carrying the formula that made it, the
figures that fed it, and — at the bottom of every trace — the record it was read from: a
bill-of-materials line, a routing step, an entry in the overhead ledger.

<img src="docs/images/traced.svg" alt="How a traced figure decomposes" width="100%">

So *"click any number to see where it came from"* is not a feature that was added afterwards. It is a
consequence of the type: a figure that cannot explain itself **cannot reach the screen**, because
there is no way to construct one.

```ts
const sc = standardCostOf(factory, 'PRD-BENCH', runOverheads(factory));

sc.standardCost.value       // 2300
sc.standardCost.formula     // "Direct material + Direct labour + Manufacturing overhead"
sc.standardCost.inputs      // [Traced, Traced, Traced] — each one opens again
explain(sc.standardCost)    // the whole derivation, as text
sources(sc.standardCost)    // every input record this figure depends on
```

---

## The chain

Three topics are usually taught as three unrelated techniques. They are not — each is the input to
the next. FactoryOS wires them into a single calculation, so moving any input moves every figure
downstream of it, and nothing else.

<img src="docs/images/the-chain.svg" alt="The FactoryOS calculation chain" width="100%">

The demo turns on this: raise the teak price from ₹150 to ₹160 and the standard cost, the cost
sheet, the break-even point and an adverse material price variance all move together — because they
were never separate figures.

---

## What it does

### Cost flow — the whole plant on one screen

Cost enters as materials and hours, pools in departments, is absorbed into products through the
rates, and leaves as cost of sales. Plus the three things only a multi-product plant can show:
capacity, the bottleneck, and over- or under-absorption.

<img src="docs/images/cost-flow.png" alt="The Cost flow screen" width="100%">

> **Contribution per constraint hour.** When a department is the bottleneck, the product to make more
> of is not the one earning most per *unit* but the one earning most per *hour of the constraint*.
> That falls straight out of the model, and no single-product exercise can express it.

### Overheads — the five steps, and a solver

Allocation, apportionment, re-apportionment, absorption rate, overhead per unit. Each step is a table
feeding the next, so the sequence is visible rather than asserted.

<img src="docs/images/overheads.png" alt="The Overheads screen" width="100%">

> **Beyond the ratio method.** The textbook re-apportions a service department on a fixed ratio,
> which only works when services serve production and nothing else. When a canteen feeds the
> maintenance crew *and* maintenance services the canteen, no fixed ratio exists — each department's
> total depends on the other's. FactoryOS solves the simultaneous equations by Gaussian elimination
> and shows the working.
>
> One algorithm covers both cases: with no service-to-service links the matrix is identity and the
> solution *is* the ratio method, exactly. The simple case is not approximated.

### Break-even — a chart drawn from the same figures as the table

<img src="docs/images/break-even.png" alt="The Break-even screen" width="100%">

Inline SVG, drawn from the same series the numbers come from, so a line and a figure cannot disagree.
With more than one product the single-product answer is wrong, and the screen says so: break-even
then depends on the sales mix, computed on the weighted contribution of one basket of it.

### Variances — ranked as an investigation

<img src="docs/images/variances.png" alt="The Variances screen" width="100%">

The net gap first, then the causes worst-adverse-first, each opening into the figures behind it and
the corrective actions for that variance type. Standards are **flexed to the output actually
achieved** — so a factory that simply made fewer units does not come out looking efficient.

### Foreman — an analyst that cannot do arithmetic

<img src="docs/images/foreman.png" alt="The Foreman screen" width="100%">

Ask *"why did it cost more than standard?"* and Foreman answers in prose, with every figure it
quoted listed underneath.

**The model never performs a calculation.** It chooses which question is being asked; the engine
computes; the model writes sentences over figures it is handed and told not to invent. A language
model asked to divide 13,680 by 1,000 is usually right and occasionally wrong, and a costing tool
that is occasionally wrong is worse than no tool at all.

Three providers, tried in the order that keeps a demo alive:

| | | |
|---|---|---|
| **Groq** | fast, good prose | needs a key and a network |
| **Ollama** | a model on this laptop | needs neither |
| **no model** | the engine's own observations, written out | **cannot fail** |

The last one is the floor, not a degraded mode. Because every number already comes from the engine,
an answer composed without any model is still correct and still cites its figures — merely less
fluent. The demo happens in a room with no Wi-Fi, and a feature that fails there is worse than one
that was never promised.

---

## Proof: it reproduces the textbook

The hardest question anyone can ask a costing tool is *"how do I know it's right?"*

<img src="docs/images/proof.png" alt="The Proof screen: 14 problems, 79 checks, all passing" width="100%">

Every problem worked through in class, executed against this engine **in the browser while you
watch** and checked against the published answer. Not a screenshot of a test run — the test run.

The same array drives Vitest and this screen, so a case cannot pass in one and fail in the other.

| # | Problem | Source | Checked |
|---|---|---|---|
| 01 | Teak bench — standard cost per unit | M3 s19–21 | material ₹1,700 · labour ₹400 · overhead ₹200 · **total ₹2,300** |
| 02 | Cloth company — all five overhead steps | M3 s44–46 | OH/denim ₹75 and ₹25 · **product cost ₹700** |
| 03 | Depts A, B and X — absorption rates | M3 s47–48 | **₹13.68** and **₹18.64** per machine hour |
| 04 | Basic cost sheet, 1,000 units | M3 s36–38 | cost of sales ₹10,75,000 · per unit ₹1,075 |
| 05 | Cost sheet with adjustments | M3 s39 | **cost of sales ₹10,85,000** · sales ₹12,35,000 |
| 06 | Carbon fibre drone frame — classify and build | M3 s37 | prime ₹22,00,000 · cost of sales ₹28,50,000 |
| 07 | Break-even — classroom exercise | M4 s40 | contribution ₹3,000 · **BEP 10 units** |
| 08 | Steel water bottle — full marginal costing | M4 s41 | **BEP 1,500 units / ₹7,50,000** · MoS 100 · target 1,800 |
| 09 | School bags — material variances | M5 s31 | usage **₹10,000 (A)** · price **₹21,000 (A)** |
| 10 | Study tables — labour variances | M5 s33 | efficiency **₹4,000 (A)** · rate **₹5,250 (A)** |
| 11 | Notebooks — sales variances | M5 s35 | quantity ₹10,000 (F) · price ₹6,000 (F) |
| 12 | Reciprocal services — *beyond the slides* | extension | canteen ₹10,816.33 · maintenance ₹8,163.27 |
| 13 | The chain holds — *integration* | extension | pool +₹20,000 → rate ₹50→₹60 → cost ₹2,300→₹2,340 |
| 14 | Conservation — *invariant* | extension | absorbed = incurred, across all three fixtures |

The last three are not on any slide. Case 12 is hand-solved from
`C = 10,000 + 0.10M` and `M = 6,000 + 0.20C` and asserted against the engine. Case 14 is the property
that must hold however the system is resolved: **production departments absorb exactly the overhead
incurred, with nothing stranded in a service department.**

```
 Test Files  2 passed (2)
      Tests  106 passed (106)
```

### Two notes on honesty

**The overhead rate.** The slides give the bench's rate as ₹50/hr without deriving it. Since the
whole project rests on that rate *not* being typed in, the fixture models a real pool: ₹1,00,000 of
factory overhead against 2,000 budgeted hours (500 benches × 4 hrs) — which is exactly ₹50/hr. The
slide's own figure, now derived rather than asserted.

**A transcription error in the source.** Slide 47 prints the total value of machinery as ₹10,00,000
while the three departments sum to ₹1,00,000. Slide 48's own answer uses the departmental figures, so
FactoryOS does too — and `crossCheckTotals()` exists specifically to flag a stated total that
disagrees with its own column, because that is precisely the mistake someone typing a problem in will
make.

---

## Beyond the exercises

Every textbook problem is single-product, flat-BOM, no-scrap and trusted-input. A costing system
cannot assume any of that.

| | |
|---|---|
| **Sub-assemblies** | A BOM line may name another product this plant makes, so a bill of materials is a tree, not a list. The engine explodes it, memoises components used in several places, rolls cost back up, and **refuses a cycle** rather than recursing forever. `explodeBom()` gives the buyer's purchase list. |
| **Scrap** | A line may expect process loss. The gross requirement is `qty ÷ (1 − scrapRate)`, because the loss falls on what is *issued*, not what is used — and expected scrap is therefore not a variance. |
| **Validation** | Errors block calculation, warnings do not, notices flag internally inconsistent input. The engine **refuses to answer rather than answer wrongly**. |
| **Capacity** | Does the plan fit the plant? A costing system that cannot see this will happily cost a plan the factory cannot run. |
| **Mix break-even** | With several products, break-even depends on the mix. |
| **Over / under absorption** | Rates are set on *budgeted* hours. If the plan does not use them, overhead spent is not overhead recovered — the figure that embarrasses a factory at year end. |
| **Scale** | Tested against a 40-department plant with a dense 8-way reciprocal service system and a 200-line, 32-operation product. Solves in under half a second. |

---

## Architecture

<img src="docs/images/architecture.svg" alt="FactoryOS architecture" width="100%">

```
packages/engine     pure TypeScript — no dependencies, no I/O, no state
packages/proof      the textbook problems as factory models
packages/foreman    the AI layer, kept away from the arithmetic
apps/web            React 19 + Vite + TypeScript strict
apps/desktop        Electron, loading the same bundle
api/                one edge function holding the Groq key server side
```

**Dependencies point inward only.** The engine does not know the UI exists. Foreman cannot produce a
figure the engine did not compute. The UI stores nothing derived — every figure recomputes from the
factory on render, because a cached number is a number that can contradict its own inputs.

The engine being pure is what buys the rest: a scenario is `runPlant()` on a modified copy, so a
comparison is *exact* rather than estimated; a test is a function call, so the proof suite can run
live in a browser; and there is no hidden state for a bug to hide in.

<details>
<summary><strong>Engine modules</strong></summary>

| Module | What it owns |
|---|---|
| `money/` | Indian digit grouping (`₹10,85,000`), ledger rounding — half away from zero, applied when a figure is *published*, not before |
| `traced.ts` | The `Traced` type and its combinators |
| `model.ts` | The factory: materials, departments, work centres, routings, overhead ledger |
| `overhead/` | The five steps, plus the reciprocal solver |
| `standard-cost/` | BOM tree explosion, scrap, routing, inherited absorption rates |
| `cost-sheet/` | The full adjustment ladder, collapsing to the plain sheet when nothing is given |
| `marginal/` | Contribution, P/V, BEP, margin of safety, target profit, chart series |
| `variance/` | Material, labour and sales variances, F/A marked, with corrective actions |
| `plant.ts` | Multi-product: capacity, mix break-even, absorption outcome, constraint ranking |
| `validate.ts` | Diagnostics, cycle detection, total cross-checks |
| `chain.ts` | The integration, and the scenario helpers |

</details>

---

## Running it

Requires Node 20 or newer.

```bash
git clone https://github.com/Aryan-lomte05/FactoryOS.git
cd FactoryOS
npm install

npm run dev          # the app at localhost:5173
npm test             # the full suite, including every textbook problem
npm run proof        # just the textbook problems
npm run typecheck    # strict, with noUncheckedIndexedAccess
```

**As a desktop application** — no dev server, no browser to configure, no network:

```bash
npm run dist -w @factoryos/desktop     # a Windows installer in apps/desktop/release
npm start -w @factoryos/desktop        # or just run it
```

**Deploying.** The repo is Vercel-ready (`vercel.json`). Set `GROQ_API_KEY` in the project's
environment and the hosted build routes Foreman through `/api/foreman`, so the key stays server side
— a key the browser can read is a key every visitor can read. Without it the site still works; it
falls back to the engine's own output.

---

## Design

The metaphor is a **foundry floor at night**. Surfaces are graphite; cost is molten copper while it
moves and pale ingot once it has set.

| | |
|---|---|
| `--bg` `#06070a` | graphite — a machine shop after hours |
| `--accent` `#e2763c` | **molten copper.** Cost in motion. The only accent; nothing else is copper |
| `--ingot` `#d9c08a` | cost that has set — a finished, final figure |
| `--fav` `#3fb863` · `--adv` `#ef4444` | **data, never decoration** |

That last rule is the one the token file exists to enforce. Green and red never appear on a button, a
hover state or a border. If something on screen is green, it means a variance went our way — nowhere
else, ever.

Type is Archivo (extended, for statements), Instrument Serif (the ledger voice), Geist Sans (the
interface) and JetBrains Mono with tabular figures and ligatures off — so a column of rupees lines up
on the decimal point, a changing figure does not jitter, and a printed formula is never silently
re-rendered as a different glyph.

---

## Acknowledgements

Built on the Financial & Cost Accounting syllabus — Modules 3, 4 and 5 — taught by **Prof. Ranjan
Gunjal**, whose worked examples are the specification this engine is tested against.

---

<div align="center">

**₹2,300. Every rupee traced.**

</div>
