<div align="center">

# FactoryOS

### Cost, traced.

**A cost accounting system for a manufacturing plant.** Bill of materials in; standard cost, overhead
absorption, cost sheet, break-even and variance forensics out — and every figure on screen opens to
show the formula and the inputs that produced it.

[![tests](https://img.shields.io/badge/tests-238%20passing-3fb863?style=flat-square&labelColor=0e1014)](#proof-it-reproduces-the-textbook)
[![proof](https://img.shields.io/badge/textbook%20problems-15%20reproduced-d9c08a?style=flat-square&labelColor=0e1014)](#proof-it-reproduces-the-textbook)
[![rag](https://img.shields.io/badge/RAG-260%20passages%20indexed-a98ad6?style=flat-square&labelColor=0e1014)](#the-syllabus-rag-over-what-was-actually-taught)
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

**The model never performs a calculation, and it never answers from general knowledge.** It chooses
which question is being asked; the engine computes the figures; the retriever finds what the course
actually taught; and the model writes sentences over both — cited, and told not to invent either.

A language model asked to divide 13,680 by 1,000 is usually right and occasionally wrong, and a
costing tool that is occasionally wrong is worse than no tool at all. The same is true of a model
asked what a lecturer said.

Three providers, tried in the order that keeps a demo alive:

| | | |
|---|---|---|
| **Groq** | fast, good prose | needs a network; the key lives on the server |
| **Ollama** | a model on this laptop | needs neither |
| **no model** | the engine's own observations, written out | **cannot fail** |

The last one is the floor, not a degraded mode. Because every number already comes from the engine,
an answer composed without any model is still correct and still cites its figures — merely less
fluent. The demo happens in a room with no Wi-Fi, and a feature that fails there is worse than one
that was never promised.

**Every answer shows how it got there.** Under each reply is a six-step trail, and none of it is
the model describing itself — each step is something the code did and can show:

1. **The question** — the words it was read as, whether it is about this company or the subject,
   and which product it names.
2. **The company** — every part of the engine's brief, which were sent and which were left out, and
   the phrase in the question that decided it.
3. **The course** — the slides the retriever offered, and the ones turned away for covering too
   little of the question.
4. **The drafts** — each model tried, how long it took, and the figure that got a draft rejected.
5. **The figures** — every number in the answer, opened to the exact engine line it was copied
   from, preferring the product the question names.
6. **The settlement** — shown as written, rewritten, or replaced by the engine's own answer.

While Foreman is working, the same steps arrive live, one at a time.

**It answers questions the screens do not.** *"What would our margin of safety be if we planned 400
benches?"*, *"If teak went up 20%, how far does break-even shift?"*, *"How many benches for a profit
of ₹5 lakh?"*, *"What if rent doubled?"* None of these figures exists anywhere in the company, and
the model still does no arithmetic:

1. **The model reads the scenario.** It is shown this factory's own levers by id: products with
   price and planned units, materials with rates, overheads with amounts, labour, fixed costs. It
   replies only with which of them the question moves, and to what.
2. **The code checks the reading.** Every id must exist in this factory and every number must be
   one the question actually states. A percentage stays a percentage, so "up 10%" cannot become
   "up ₹10". A reading that fails is dropped.
3. **The engine runs the whole plant again** on a copy, with the change, and writes both sets of
   figures side by side: contribution, P/V, profit, break-even in revenue and units, margin of
   safety, capacity and absorption. It also says *why* break-even moved, for example that the mix
   moved towards the product with the higher P/V ratio.
4. **The model explains** from those lines, and the figure check holds it to them like any other.

With no model, a set of rules reads the scenario instead, and the engine does the rest the same way.

Alongside each brief go **insights** that no single screen shows, each worked out by re-running the
engine. They cover which lever profit is most sensitive to (a 10% adverse move in each, ranked), how
far break-even moves when prices, fixed costs or variable costs do, operating leverage, and what
the variances have in common across products.

**It is never out of date.** Every question rebuilds the company from the engine at that moment. Change one
actual rate by a rupee, add a product or edit an overhead on any screen, then ask Foreman, and the
answer is about the company as it now stands. A remembered answer is keyed to a fingerprint of the
whole brief, so after any edit it can never be served again. Tests make exactly these edits and
check.

---

## The syllabus: RAG over what was actually taught

The engine answers questions *about this factory*. It cannot answer what a term means — and a model
answering that from memory is a model that will eventually attribute something to the syllabus that
is not in it.

<img src="docs/images/syllabus.png" alt="The Syllabus screen: retrieval over the course material" width="100%">

So the course material is a first-class part of the system: **five lecture decks, nine tutorial
sheets and the project brief**, extracted slide by slide at build time and committed as JSON —
260 passages, ~27,000 words, 233 KB.

```
scripts/ingest_corpus.py  →  packages/rag/data/corpus.json  →  BM25 index, in the browser
```

Build-time and committed, rather than parsed at runtime, for two reasons: the demo runs offline and
cannot depend on a file sitting in someone's Downloads folder, and **a committed corpus is
reviewable** — you can read exactly what the system is allowed to quote, in a diff, before it
answers anything.

### Why BM25 and not embeddings

Embeddings would mean either a paid API or a model downloaded at runtime. This has to be free and
has to work in a room with no network, so both are out.

That constraint turned out not to be a compromise. On a 27,000-word single-subject corpus full of
exact technical terms, lexical retrieval is genuinely the better tool: someone asking about "margin
of safety" wants the slide that *says* margin of safety, not the one that is semantically adjacent.
It runs in about a millisecond, needs no model, and is completely deterministic — the same property
the rest of the engine is built on.

What BM25 genuinely cannot do is match a paraphrase sharing no vocabulary. In this domain nearly all
of that gap is abbreviations, so the tokeniser closes it directly:

| You type | The slide says | Why it matches |
|---|---|---|
| `BEP` | "break even point" | abbreviations expand before indexing **and** querying |
| `MoS` | "margin of safety" | ″ |
| `₹10,85,000` | `10,85,000` | figures normalise across formatting and grouping |
| `labor` | "labour" | spelling variants resolve in both directions |

On top of standard Okapi BM25: a **heading bonus** (a term in the slide's title beats one buried in
a table of figures), a **phrase bonus** (`margin of safety` as a phrase beats three loose words),
and **kind weighting** — a lecture slide outranks a tutorial sheet on a tie, because a tutorial asks
the question and a lecture answers it.

24 tests fix this behaviour, including the one that matters most: an off-topic question returns
**nothing**, rather than the least-bad match.

---

## Proof: it reproduces the textbook

The hardest question anyone can ask a costing tool is *"how do I know it's right?"*

<img src="docs/images/proof.png" alt="The Proof screen: 16 problems, 108 checks, all passing" width="100%">

Every problem worked through in class, executed against this engine **in the browser while you
watch** and checked against the published answer. Not a screenshot of a test run — the test run.

The same array drives Vitest and this screen, so a case cannot pass in one and fail in the other.

| # | Problem | Source | Checked |
|---|---|---|---|
| 01 | Teak bench — standard cost per unit | M3 s19–21 | material ₹1,700 · labour ₹400 · overhead ₹200 · **total ₹2,300** |
| 02 | Teak bench — the cost sheet in three columns | M3 s21 | per bench: standard ₹2,300 · actual ₹2,350 · **₹50 (A)** · profit ₹900 → ₹850 |
| 03 | Teak & Co. in full — two products, WIP, scrap, stocks | M3 s21, s36–39 | rates ₹50 and ₹40/hr · table ₹3,400 with 5% scrap · bench works cost ₹11,31,000 · **cost of sales ₹12,09,500** |
| 04 | Cloth company — all five overhead steps | M3 s44–46 | OH/denim ₹75 and ₹25 · **product cost ₹700** |
| 05 | Depts A, B and X — absorption rates | M3 s47–48 | **₹13.68** and **₹18.64** per machine hour |
| 06 | Basic cost sheet, 1,000 units | M3 s36–38 | cost of sales ₹10,75,000 · per unit ₹1,075 |
| 07 | Cost sheet with adjustments | M3 s39 | **cost of sales ₹10,85,000** · sales ₹12,35,000 |
| 08 | Carbon fibre drone frame — classify and build | M3 s37 | prime ₹22,00,000 · cost of sales ₹28,50,000 |
| 09 | Break-even — classroom exercise | M4 s40 | contribution ₹3,000 · **BEP 10 units** |
| 10 | Steel water bottle — full marginal costing | M4 s41 | **BEP 1,500 units / ₹7,50,000** · MoS 100 · target 1,800 |
| 11 | School bags — material variances | M5 s31 | usage **₹10,000 (A)** · price **₹21,000 (A)** |
| 12 | Study tables — labour variances | M5 s33 | efficiency **₹4,000 (A)** · rate **₹5,250 (A)** |
| 13 | Notebooks — sales variances | M5 s35 | quantity ₹10,000 (F) · price ₹6,000 (F) |
| 14 | Reciprocal services — *beyond the slides* | extension | canteen ₹10,816.33 · maintenance ₹8,163.27 |
| 15 | The chain holds — *integration* | extension | pool +₹20,000 → rate ₹50→₹60 → cost ₹2,300→₹2,340 |
| 16 | Conservation — *invariant* | extension | absorbed = incurred, across all three fixtures |

The last three are not on any slide. Case 14 is hand-solved from
`C = 10,000 + 0.10M` and `M = 6,000 + 0.20C` and asserted against the engine. Case 16 is the property
that must hold however the system is resolved: **production departments absorb exactly the overhead
incurred, with nothing stranded in a service department.**

Case 02 reproduces slide 21's standard, actual and variance columns line by line over a month of 500
benches, and asserts two invariants on top: that **the line variances add up to the variance on cost
of sales**, and that **profit moved by exactly what sales and cost moved**. The first of those caught
a real defect — profit was being totalled as if it were a cost element, which doubled the net
variance.

```
 Test Files  5 passed (5)
      Tests  238 passed (238)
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
packages/rag        BM25 over the lecture decks and tutorials
packages/foreman    the AI layer, kept away from both the arithmetic and the facts
apps/web            React 19 + Vite + TypeScript strict
apps/desktop        Electron, loading the same bundle
api/                one edge function holding the Groq key server side
```

The division of labour, stated plainly:

| | | |
|---|---|---|
| **the engine** | computes figures | arithmetic, never a model |
| **the retriever** | finds what was taught | lexical search, never a model |
| **Foreman** | puts them into sentences | a model, never a figure |

**Dependencies point inward only.** The engine does not know the UI exists. Foreman cannot produce a
figure the engine did not compute, nor a citation the retriever did not return. The UI stores nothing derived — every figure recomputes from the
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

> **Install from the repository root.** `npm install -w <workspace>` prunes the rest of the tree in
> this layout — it will quietly remove Vite and break the web build.

**Rebuilding the syllabus corpus**, only needed if the decks themselves change:

```bash
python scripts/ingest_corpus.py --src "path/to/the/decks"
```

**As a desktop application** — no dev server, no browser to configure, no network:

```bash
npm run desktop:dir    # an app folder in apps/desktop/release/win-unpacked
npm run desktop        # the full NSIS installer and a portable exe
```

Packaging runs from a staging directory that declares no dependencies. That is
deliberate: electron-builder's "install production dependencies" step, run inside an npm workspace,
reifies the *root* tree and prunes every devDependency — including the very binary it is in the
middle of invoking. Staging puts the build out of its own reach.

On Windows the signing step fails with `Cannot create symbolic link` unless Developer Mode is on;
the application is already fully built by that point and only the signature is missing, which an
in-person demo does not need.

All build caches stay inside the repository in `dev-cache/` (ignored by git), not under the user profile. Electron and
electron-builder default to `AppData` / `~/Library`, which is the system drive — usually the one
with least room — and they run to several hundred megabytes with nothing in the project hinting at
it. Override with `FACTORYOS_CACHE_DIR` if your project drive is the small one.

**Deploying.** The repo is Vercel-ready (`vercel.json`) and auto-deploys on every push to `main`.
Set `GROQ_API_KEY` in the project's environment and the hosted build routes Foreman through
`/api/foreman`, so the key stays server side — a key the browser can read is a key every visitor can
read. Without it the site still works; it falls back to a local model, and then to the engine and
the retriever on their own.

More keys can be added as `GROQ_API_KEY_2` … `GROQ_API_KEY_9` (or several, comma-separated, in
`GROQ_API_KEYS`). Groq's rate limits belong to the account a key was made in, so keys from different
accounts are separate buckets: the relay tries the best model on every key before it drops to a
smaller model, skips a key that has been revoked, and starts each request from a different key so
the load is spread.

**Running Foreman against a local model.** Ollama refuses cross-origin requests by default, so start
it with this page's origin allowed, or the browser's `fetch` fails with nothing useful to show:

```bash
OLLAMA_ORIGINS=* ollama serve            # macOS / Linux
$env:OLLAMA_ORIGINS="*"; ollama serve    # PowerShell
```

---

## Design

The metaphor is a **duplicate book** — the voucher and challan books every Indian factory office
still keeps, where the original is written over a sheet of carbon and the copy underneath carries
the same figures, traced.

It is the right metaphor because it is literally what the product does. Lifting the top sheet to
check the copy underneath is exactly the gesture of clicking a number to see its derivation.

Everything on screen is one of **three inks**:

| | |
|---|---|
| **Press black** `#24201a` | the printed form — rules, headings, labels, figures |
| **Carbon violet** `#3430a6` | **the trace.** Anything you can open to see where it came from, and nothing else |
| **Stamp red / green** `#bf2a20` · `#19733f` | **engine verdicts only** |

Those last two are the rules the token file exists to enforce. Stamp inks state a **verdict the
engine reached about your factory** — a variance's direction, a profit or a loss, a department over
capacity, a check that failed. Never a button, never a hover, never a border. The test for any new
use: *did the engine decide this, or did a designer?*

A traceable figure carries a **dotted carbon rule** beneath it — the line a copy tears along.
Opening one produces a carbon slip: pink duplicate paper, the working written through in carbon,
each step numbered in a ruled margin. Figures *travel* to new values rather than snapping, so when
you change the teak price you watch every figure downstream of it move.

Type is Bricolage Grotesque (condensed, for form headings), Schibsted Grotesk (the interface) and
Spline Sans Mono with tabular figures and ligatures off — so a column of rupees lines up on the
decimal point, a changing figure does not jitter, and a printed formula is never silently
re-rendered as a different glyph.

> The first build was the opposite — a dark foundry floor in graphite and copper. It looked good and
> it was wrong: it vanishes on a projector, it borrowed its look from security tooling rather than
> from the paper this subject is made of, and a hairline says "clickable" where a carbon rule says
> "lift this". [`docs/DESIGN.md`](docs/DESIGN.md) has the full argument.

---

## Acknowledgements

Built on the Financial & Cost Accounting syllabus — Modules 3, 4 and 5 — taught by **Prof. Ranjan
Gunjal**, whose worked examples are the specification this engine is tested against.

Designed and built by [**@Aryan-lomte05**](https://github.com/Aryan-lomte05).

---

<div align="center">

**₹2,300. Every rupee traced.**

</div>
