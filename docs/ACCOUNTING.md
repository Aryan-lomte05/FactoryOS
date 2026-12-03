# The accounting

What FactoryOS computes, in the order it computes it, with the formula for each step and a note on
where the engine goes past the textbook.

This document is the specification. If this file and the code disagree, the code is wrong.

---

## 1. Standard cost

> Module 3, slides 18–21

A standard cost is a predetermined cost for making one unit under normal conditions. It is built
from two documents an engineer already maintains:

- the **bill of materials** — what the product is made of
- the **routing** — what is done to it, where, and for how long

```
standard cost = direct material + direct labour + absorbed overhead
```

### Direct material

For each BOM line:

```
gross qty = standard qty ÷ (1 − scrap rate)
line cost = gross qty × standard rate
```

Scrap is grossed **up**, not added on, because the loss falls on what is *issued*, not on what ends
up in the product. To end with 10 kg after a 5% loss you must issue `10 ÷ 0.95 = 10.526`, not
`10 × 1.05 = 10.5`.

A consequence worth stating: **expected scrap is not a variance.** If the standard allows 5% and 5%
is lost, nothing has gone wrong, and the usage variance is nil.

### Sub-assemblies

A BOM line may name a material the plant buys *or* another product the plant makes. The second case
makes a bill of materials a tree:

```
Bench
├── Frame            (sub-assembly, made in-house)
│   ├── Leg × 4      (sub-assembly)
│   │   └── Teak 1 kg
│   └── Rail × 2
└── Polish 0.5 L
```

A sub-assembly's standard cost is computed first and then used as that line's *rate*. Components
used in several places are costed once and memoised. A bill of materials that contains itself is
refused with `BomCycleError` rather than recursed into.

### Direct labour and absorbed overhead

For each routing operation:

```
labour cost   = standard hours × work centre labour rate
overhead cost = standard hours × the department's absorption rate
```

**The absorption rate is never entered on the routing.** It is inherited from the department the work
centre belongs to, computed by §2. This is the join that makes the project one system rather than
five calculators: change the factory rent and the bench's standard cost moves.

### Prime and conversion cost

```
prime cost      = direct material + direct labour
conversion cost = direct labour + absorbed overhead
```

---

## 2. Overheads

> Module 3, slides 40–48

Overhead is cost that cannot be traced to one unit. Getting it onto a unit anyway takes five steps.

### Step 1 — Allocation

A cost that belongs wholly to one department goes straight to it. The maintenance contract for the
stitching machines is a stitching cost; nothing is split.

### Step 2 — Apportionment

A shared cost is divided across departments on a base that stands in for how much of it each one
caused:

| Cost | Base |
|---|---|
| Factory rent | floor area |
| Electric power | horsepower of machines |
| Depreciation | value of machinery |
| Electricity (lighting) | number of electrical points |
| Canteen | number of employees |

```
department's share = cost × (its base ÷ total base)
```

Only departments that actually record that base participate — a canteen with no machinery takes no
depreciation.

### Step 3 — Re-apportionment

Service departments do not make anything, so their cost must reach production before it can be
absorbed.

**The ratio method** (what the slides do): the service department's cost is split across the
production departments in a given ratio, e.g. 6:4.

**The reciprocal method** (where FactoryOS goes further): when service departments serve *each
other*, no fixed ratio exists, because each one's total depends on the other's. A canteen that feeds
the maintenance crew receives maintenance's services in return:

```
C = 10,000 + 0.10 M
M =  6,000 + 0.20 C
```

Written generally, if `s(j→i)` is the share department *j* sends to department *i*, then each service
department's distributable total **T** satisfies

```
T_i = P_i + Σ_j s(j→i) · T_j
```

which rearranges to the linear system `(I − Sᵀ) T = P`, solved by Gaussian elimination with partial
pivoting.

> **One algorithm covers both.** When no service department serves another, `Sᵀ` is zero, `T = P`,
> and the result *is* the ratio method — exactly, not approximately. The simple case is not a special
> case.

Whichever path is taken, one property must hold, and it is asserted as a test:

```
Σ overhead absorbed by production departments = Σ overhead incurred
```

Nothing is created, and nothing is left stranded in a service department.

### Step 4 — Absorption rate

```
absorption rate = department's overhead after re-apportionment ÷ its budgeted hours
```

Per **labour hour** or per **machine hour**, as the department declares.

### Step 5 — Overhead per unit

```
overhead per unit = absorption rate × hours the product spends in that department
```

Which is where §1's routing picks it up.

---

## 3. The cost sheet

> Module 3, slides 36–39

The ladder, with every adjustment the slides name:

```
   Opening stock of raw materials
 + Purchases of raw materials
 − Closing stock of raw materials
 + Inward freight
 ─────────────────────────────────
 = DIRECT MATERIALS
 + Direct labour
 + Direct expenses
 ─────────────────────────────────
 = PRIME COST
 + Factory overheads
 + Opening work in progress
 − Closing work in progress
 − Sale of scrap
 ─────────────────────────────────
 = WORKS COST  (factory cost)
 + Administration overheads
 ─────────────────────────────────
 = COST OF PRODUCTION
 + Opening finished goods
 − Closing finished goods
 ─────────────────────────────────
 = COST OF GOODS SOLD
 + Selling & distribution overheads
 ─────────────────────────────────
 = COST OF SALES
 + Profit
 ─────────────────────────────────
 = SALES
```

With every adjustment left at zero, this collapses **exactly** to the plain slide-36 sheet, so one
function serves both forms.

Either profit or sales may be given; the other is derived.

---

## 4. Marginal costing and break-even

> Module 4, slides 36–41

The technique rests on one split: a cost either varies with output or it does not.

```
contribution per unit = selling price − variable cost per unit
P/V ratio             = contribution ÷ selling price
break-even (units)    = fixed costs ÷ contribution per unit
break-even (₹)        = break-even units × selling price
margin of safety      = planned sales − break-even sales
units for target P    = (fixed costs + target profit) ÷ contribution per unit
```

The P/V ratio is independent of volume, which is why it is the figure to compare products on.

### Which costs are variable?

FactoryOS treats **prime cost** as variable and absorbed factory overhead as fixed. The overhead pool
does not grow because one more bench is made; it is a fixed sum recovered *through* the rate. Putting
absorbed overhead into the variable cost would understate contribution and overstate break-even.

### More than one product

With several products the single-product formula is simply the wrong question, because each product
contributes differently. Break-even then depends on the **mix**.

A *basket* is the planned mix in miniature — if the plan is 3 benches to 1 table, a basket is 0.75 of
a bench and 0.25 of a table:

```
contribution per basket = Σ (mix share × contribution per unit)
break-even baskets      = fixed costs ÷ contribution per basket
product at break-even   = break-even baskets × its mix share
```

Change the mix and break-even moves even if nothing else does.

---

## 5. Variances

> Module 5, slides 29–35

A variance is the gap between plan and outcome, split so each piece names one cause.

```
Material usage     = (actual qty   − standard qty  ) × standard rate
Material price     = (actual rate  − standard rate ) × actual qty
Labour efficiency  = (actual hours − standard hours) × standard rate
Labour rate        = (actual rate  − standard rate ) × actual hours
Sales quantity     = (actual qty   − budgeted qty  ) × budgeted price
Sales price        = (actual price − budgeted price) × actual qty
```

### Flexed standards

The standard quantity is always the standard **for the output actually achieved**, never the original
plan:

```
standard qty allowed = standard qty per unit × actual output
```

Without this, a factory that simply made fewer units would appear to have used less material and
look efficient. Flexing removes volume from the comparison so what is left is genuinely efficiency
and price.

### Sign convention

For a **cost**, spending more than standard is **Adverse**. For **revenue**, earning more than
standard is **Favourable**. Variances are reported as magnitudes with an F/A marking —
`₹10,000 (A)`, never `−₹10,000` — because that is how a cost sheet prints them and because a bare
minus sign says nothing about whether it is good news.

### Corrective actions

Each variance type carries the actions from slides 32 and 34 — renegotiate supplier contracts for an
adverse price variance, recalibrate machinery for an adverse usage variance, and so on. A variance
nobody acts on is just arithmetic.

### The cost sheet in three columns

> This is the join between §3 and §5, and the thing a cost sheet at standard is incomplete without.

Slide 21 shows a three-column statement for one product; slide 39 shows a one-column cost sheet for
a period. The two put together give the real thing: **the full cost sheet ladder, every line of it
carrying standard, actual and the variance between.**

| Particulars | Standard | Actual | Variance |
|---|---:|---:|---:|
| Direct materials | 8,50,000 | 9,00,000 | 50,000 (A) |
| Direct labour | 2,00,000 | 1,75,000 | 25,000 (F) |
| **Prime cost** | **10,50,000** | **10,75,000** | **25,000 (A)** |
| Add: Factory overheads | 1,00,000 | 1,00,000 | nil |
| **Works cost** | **11,50,000** | **11,75,000** | **25,000 (A)** |
| **Cost of sales** | **11,50,000** | **11,75,000** | **25,000 (A)** |
| Add: Profit | 4,50,000 | 4,25,000 | 25,000 (A) |
| Sales | 16,00,000 | 16,00,000 | nil |

*500 benches. Per bench: standard ₹2,300, actual ₹2,350, ₹50 adverse — Module 3 slide 21 exactly.*

**Why this rather than a variance report beside a cost sheet.** A variance report answers *which of
the four classical variances fired*. A comparative cost sheet answers *where in the cost of this
period the money went* — which includes lines no classical variance covers: administration,
selling, distribution, direct expenses. **Every line of cost is capable of a variance, and only
some of them have a textbook name.**

**Both columns stand at the output actually achieved.** A standard column at budgeted volume
compared against an actual column at a different one puts volume into every variance on the sheet
and then calls it efficiency.

**Two invariants, and they earn their keep.** The line variances must add up to the variance on cost
of sales, and profit must move by exactly what sales and cost moved, in opposite senses. The first
of those caught a real defect while this was being built: profit sits on the sheet as an element but
is not a cost, and totalling it alongside the costs added the consequence to its own causes and
doubled the net variance.

### The reconciliation, stated as a ladder

The same thing read vertically, which is how a textbook writes it:

```
   Cost of sales at standard
 + adverse variances            we spent more than the standard allowed
 − favourable variances         we spent less
 ───────────────────────────────
 = Cost of sales at actual
```

and the same ladder, **with the signs reversed**, carries standard profit to actual profit — an
adverse variance costs profit. That reversal is the half most often got wrong.

This is what a textbook means by *transferring the variances to the Costing Profit & Loss Account*.
Without it, a standard cost sheet reports a profit nobody earned.

Worked on the teak bench, which is Module 3 slide 21 in full:

| | |
|---:|---|
| ₹2,300 | cost of sales at standard |
| **+ ₹100** | material price variance, adverse — teak bought at ₹160 against a standard of ₹150 |
| **− ₹50** | labour efficiency variance, favourable — assembly took 1 hour against a standard of 1.5 |
| **= ₹2,350** | cost of sales at actual |

and on profit, at a selling price of ₹3,200: **₹900 at standard, ₹850 in fact.**

**One rule, because getting it wrong is silent.** The reconciliation is only valid at the output the
variances were measured on. A cost sheet drawn for 500 benches cannot be reconciled against
variances measured on one, so the standard cost is always recomputed at the actual output rather
than taken from a cost sheet drawn for some other volume.

**And one check worth running.** Actual cost can be reached two independent ways: standard plus the
net variance, and the recorded quantities multiplied by the recorded rates. They must agree to the
rupee. If they do not, a variance is being double counted or missed, and every figure on the
reconciliation is wrong by the same amount. The engine exposes this as `reconciliationHolds()`, the
Proof screen asserts it, and the Cost sheet screen prints both numbers side by side rather than
asking to be trusted.

---

## 6. The plant

> Not in the syllabus. Three things only appear once a plant makes more than one product.

### Capacity

Each department has budgeted hours; the product mix consumes them.

```
hours required = Σ (hours per unit in that department × planned units)
utilisation    = hours required ÷ budgeted hours
```

A costing system that cannot see this will happily cost a plan the factory cannot run.

### Over- and under-absorption

Absorption rates are set on **budgeted** hours. If the mix actually run consumes different hours,
overhead absorbed is not overhead incurred:

```
over / (under) absorption = overhead absorbed − overhead incurred
```

Under-absorbed means some overhead was never recovered through product cost. This is the figure that
embarrasses a factory at year end.

### Contribution per constraint hour

When a department is the bottleneck, the product to make more of is **not** the one with the highest
contribution per unit, but the highest contribution per hour of that constraint:

```
contribution per constraint hour = contribution per unit ÷ hours on the constraint
```

A product earning ₹400 per unit in 1 hour is worse than one earning ₹300 in half an hour. This is the
one decision a costing system is uniquely able to make, and it falls straight out of the model.

---

## Rounding

Figures are rounded **when published**, not as they are computed, and half away from zero — the
convention a ledger uses.

One exception, and it was found by a failing test rather than by foresight: a quantity that other
figures are *multiplied by* — a break-even volume, a BOM quantity — is carried at working precision
and rounded only for display. Rounding 71.4285 units to 71.43 and then multiplying by a ₹1,000
selling price puts rupees of error into break-even revenue.
