# Proof

> **This file is generated.** Run `npx tsx scripts/gen-proof-doc.ts` to rebuild it.

Every problem worked through in class, executed against the engine and checked against the
published answer. The same array drives Vitest, the in-app Proof screen and this document, so a
case cannot pass in one and fail in another.

```
Problems  16
Checks    108
Passed    108
Failed    0
```

---

## 01 · Teak bench — standard cost per unit

**Module 3 — Slides 19–21** · 7 checks, all pass

> From the bill of materials and the routing, what should one teak bench cost to make?

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Overhead absorption rate (derived, not typed in) | ₹50.00/hr | ₹50.00/hr | match |
| Direct material | ₹1,700.00 | ₹1,700.00 | match |
| Direct labour | ₹400.00 | ₹400.00 | match |
| Manufacturing overhead | ₹200.00 | ₹200.00 | match |
| Prime cost | ₹2,100.00 | ₹2,100.00 | match |
| Total standard cost | ₹2,300.00/unit | ₹2,300.00/unit | match |
| Total standard hours | 4 hrs | 4 hrs | match |

## 02 · Teak bench — the cost sheet in three columns

**Module 3 — Slide 21** · 15 checks, all pass

> A month of 500 benches, costed at 2,300 each and closed at 2,350. Reproduce Sir’s standard, actual and variance columns line by line, and show that the line variances add up to the bottom line.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Material — standard | ₹1,700.00/unit | ₹1,700.00/unit | match |
| Material — actual | ₹1,800.00/unit | ₹1,800.00/unit | match |
| Material — variance | ₹100.00/unit (A) | ₹100.00/unit (A) | match |
| Labour — standard | ₹400.00/unit | ₹400.00/unit | match |
| Labour — actual | ₹350.00/unit | ₹350.00/unit | match |
| Labour — variance | ₹50.00/unit (F) | ₹50.00/unit (F) | match |
| Manufacturing overhead — standard | ₹200.00/unit | ₹200.00/unit | match |
| Manufacturing overhead — actual | ₹200.00/unit | ₹200.00/unit | match |
| Cost of sales — standard | ₹2,300.00/unit | ₹2,300.00/unit | match |
| Cost of sales — actual | ₹2,350.00/unit | ₹2,350.00/unit | match |
| Net variance | ₹50.00/unit (A) | ₹50.00/unit (A) | match |
| Profit — standard | ₹900.00/unit | ₹900.00/unit | match |
| Profit — actual (what the bank sees) | ₹850.00/unit | ₹850.00/unit | match |
| Line variances add up to the variance on cost of sales | holds | holds | match |
| Profit moves by exactly what sales and cost moved | holds | holds | match |

## 03 · Teak & Co. in full — slide 21 survives a real plant

**Module 3 — Slides 19–21, 38–39, 44** · 14 checks, all pass

> Put the bench in a plant with a second product, a maintenance department and stocks on both sides of the month. Overheads must still reach ₹50 an hour, the bench must still cost ₹2,300 against ₹2,350, and both full cost sheets must reconcile.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Bench Works absorption rate, after re-apportionment | ₹50.00/hr | ₹50.00/hr | match |
| Table Works absorption rate | ₹40.00/hr | ₹40.00/hr | match |
| Bench — standard cost (slide 21) | ₹2,300.00/unit | ₹2,300.00/unit | match |
| Table — standard cost, with 5% scrap on teak | ₹3,400.00/unit | ₹3,400.00/unit | match |
| Bench — material, standard (slide 21) | ₹1,700.00/unit | ₹1,700.00/unit | match |
| Bench — material, actual (slide 21) | ₹1,800.00/unit | ₹1,800.00/unit | match |
| Bench — labour, actual (slide 21) | ₹350.00/unit | ₹350.00/unit | match |
| Bench — works cost, after WIP and scrap | ₹11,31,000.00 | ₹11,31,000.00 | match |
| Bench — cost of sales, actual | ₹12,09,500.00 | ₹12,09,500.00 | match |
| Table — net variance | ₹35,500.00 (A) | ₹35,500.00 (A) | match |
| Bench sheet — line variances reach the bottom line | holds | holds | match |
| Bench sheet — profit reconciles | holds | holds | match |
| Table sheet — line variances reach the bottom line | holds | holds | match |
| Table sheet — profit reconciles | holds | holds | match |

## 04 · Cloth company — allocation, apportionment, absorption

**Module 3 — Slides 44–46** · 12 checks, all pass

> Stitching, Finishing and a Canteen. Work the overheads through all five steps and find the total cost of one denim.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Stitching — primary overhead (1st step) | ₹30,000.00 | ₹30,000.00 | match |
| Finishing — primary overhead (1st step) | ₹10,000.00 | ₹10,000.00 | match |
| Canteen — primary overhead (1st step) | ₹20,000.00 | ₹20,000.00 | match |
| Stitching — after re-apportionment (3rd step) | ₹45,000.00 | ₹45,000.00 | match |
| Finishing — after re-apportionment (3rd step) | ₹15,000.00 | ₹15,000.00 | match |
| Stitching — absorption rate (4th step) | ₹150.00/hr | ₹150.00/hr | match |
| Finishing — absorption rate (4th step) | ₹100.00/hr | ₹100.00/hr | match |
| Stitching overhead per denim (5th step) | ₹75.00/unit | ₹75.00/unit | match |
| Finishing overhead per denim (5th step) | ₹25.00/unit | ₹25.00/unit | match |
| Direct material per denim | ₹400.00/unit | ₹400.00/unit | match |
| Direct labour per denim | ₹200.00/unit | ₹200.00/unit | match |
| Total product cost per denim | ₹700.00/unit | ₹700.00/unit | match |

## 05 · Depts A, B and X — overhead absorption rates

**Module 3 — Slides 47–48** · 7 checks, all pass

> Two production departments and one service department. Apportion rent on floor area, power on horsepower and depreciation on machine value, re-apportion X in 6:4, and find each rate per machine hour.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Dept A — primary overhead | ₹9,000.00 | ₹9,000.00 | match |
| Dept B — primary overhead | ₹6,200.00 | ₹6,200.00 | match |
| Dept X — primary overhead | ₹7,800.00 | ₹7,800.00 | match |
| Dept A — after X re-apportioned 6:4 | ₹13,680.00 | ₹13,680.00 | match |
| Dept B — after X re-apportioned 6:4 | ₹9,320.00 | ₹9,320.00 | match |
| Dept A — absorption rate per machine hour | ₹13.68/hr | ₹13.68/hr | match |
| Dept B — absorption rate per machine hour | ₹18.64/hr | ₹18.64/hr | match |

## 06 · Basic cost sheet — 1,000 units

**Module 3 — Slides 36–38** · 8 checks, all pass

> The plain cost sheet, with the per-unit column alongside the totals.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Prime cost | ₹7,50,000.00 | ₹7,50,000.00 | match |
| Works cost | ₹9,00,000.00 | ₹9,00,000.00 | match |
| Cost of production | ₹10,00,000.00 | ₹10,00,000.00 | match |
| Cost of sales | ₹10,75,000.00 | ₹10,75,000.00 | match |
| Sales | ₹12,00,000.00 | ₹12,00,000.00 | match |
| Cost of production per unit | ₹1,000.00/unit | ₹1,000.00/unit | match |
| Cost of sales per unit | ₹1,075.00/unit | ₹1,075.00/unit | match |
| Sales per unit | ₹1,200.00/unit | ₹1,200.00/unit | match |

## 07 · Standard cost sheet with adjustments

**Module 3 — Slide 39** · 7 checks, all pass

> Build the full cost sheet, adjusting for raw material stock and freight, work-in-progress and scrap, and finished goods stock.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Direct materials (after stock and freight) | ₹4,85,000.00 | ₹4,85,000.00 | match |
| Prime cost | ₹7,85,000.00 | ₹7,85,000.00 | match |
| Works cost (after WIP and scrap) | ₹8,60,000.00 | ₹8,60,000.00 | match |
| Cost of production | ₹9,60,000.00 | ₹9,60,000.00 | match |
| Cost of goods sold (after FG stock) | ₹10,10,000.00 | ₹10,10,000.00 | match |
| Cost of sales | ₹10,85,000.00 | ₹10,85,000.00 | match |
| Sales | ₹12,35,000.00 | ₹12,35,000.00 | match |

## 08 · Carbon fibre drone frame — classify and build the sheet

**Module 3 — Slide 37** · 4 checks, all pass

> Eleven costs given in a list. Decide which are direct, which are factory overhead, which are administration and which are selling and distribution, then find prime cost, factory cost, cost of production and cost of sales.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Prime cost | ₹22,00,000.00 | ₹22,00,000.00 | match |
| Factory cost | ₹24,50,000.00 | ₹24,50,000.00 | match |
| Cost of production | ₹27,00,000.00 | ₹27,00,000.00 | match |
| Cost of sales | ₹28,50,000.00 | ₹28,50,000.00 | match |

## 09 · Break-even point — classroom exercise

**Module 4 — Slide 40** · 3 checks, all pass

> Material 4,000 and labour 2,000 per unit; rent 20,000, electricity 5,000 and insurance 5,000 fixed; selling price 9,000. Find the break-even point.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Variable cost per unit | ₹6,000.00/unit | ₹6,000.00/unit | match |
| Contribution per unit | ₹3,000.00/unit | ₹3,000.00/unit | match |
| Break-even point | 10 units | 10 units | match |

## 10 · Steel water bottle — full marginal costing

**Module 4 — Slide 41** · 7 checks, all pass

> Marginal cost and contribution per unit, break-even in units and rupees, margin of safety, and the volume needed for a target profit of 60,000.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Marginal cost per unit | ₹300.00/unit | ₹300.00/unit | match |
| Contribution per unit | ₹200.00/unit | ₹200.00/unit | match |
| Break-even point (units) | 1,500 units | 1,500 units | match |
| Break-even point (₹) | ₹7,50,000.00 | ₹7,50,000.00 | match |
| Margin of safety (units) | 100 units | 100 units | match |
| Units for ₹60,000 target profit | 1,800 units | 1,800 units | match |
| Revenue for ₹60,000 target profit | ₹9,00,000.00 | ₹9,00,000.00 | match |

## 11 · School bags — material usage and price variances

**Module 5 — Slide 31** · 5 checks, all pass

> 2 metres of canvas at 100 per metre is standard. 1,000 bags were made using 2,100 metres bought at 110.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Total standard cost | ₹2,00,000.00 | ₹2,00,000.00 | match |
| Total actual cost | ₹2,31,000.00 | ₹2,31,000.00 | match |
| Material usage variance | ₹10,000.00 (A) | ₹10,000.00 (A) | match |
| Material price variance | ₹21,000.00 (A) | ₹21,000.00 (A) | match |
| Total material cost variance | ₹31,000.00 (A) | ₹31,000.00 (A) | match |

## 12 · Study tables — labour efficiency and rate variances

**Module 5 — Slide 33** · 5 checks, all pass

> 5 hours at 80 per hour is standard. 200 tables were made in 1,050 hours at 85 per hour.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Total standard amount | ₹80,000.00 | ₹80,000.00 | match |
| Total actual amount | ₹89,250.00 | ₹89,250.00 | match |
| Labour efficiency variance | ₹4,000.00 (A) | ₹4,000.00 (A) | match |
| Labour rate variance | ₹5,250.00 (A) | ₹5,250.00 (A) | match |
| Total labour cost variance | ₹9,250.00 (A) | ₹9,250.00 (A) | match |

## 13 · School notebooks — sales quantity and price variances

**Module 5 — Slide 35** · 2 checks, all pass

> 1,000 notebooks budgeted at 50; 1,200 actually sold at 55.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Sales quantity variance | ₹10,000.00 (F) | ₹10,000.00 (F) | match |
| Sales price variance | ₹6,000.00 (F) | ₹6,000.00 (F) | match |

## 14 · Reciprocal service departments — beyond the slides

**Module 3 — Extension** · 5 checks, all pass

> The canteen feeds the maintenance crew and maintenance services the canteen, so no fixed ratio exists. Solved as simultaneous equations: C = 10,000 + 0.10M and M = 6,000 + 0.20C.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Canteen total to distribute | ₹10,816.33 | ₹10,816.33 | match |
| Maintenance total to distribute | ₹8,163.27 | ₹8,163.27 | match |
| Machining — final overhead | ₹29,081.63 | ₹29,081.63 | match |
| Assembly — final overhead | ₹20,918.37 | ₹20,918.37 | match |
| Every rupee absorbed by production (nothing stranded) | ₹50,000.00 | ₹50,000.00 | match |

## 15 · The chain holds — overheads really do reach the product

**Module 3 — Integration** · 4 checks, all pass

> Raise the Bench Works overhead pool from 1,00,000 to 1,20,000 and nothing else. The absorption rate, the overhead per bench and the standard cost must all move together.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Absorption rate before | ₹50.00/hr | ₹50.00/hr | match |
| Absorption rate after | ₹60.00/hr | ₹60.00/hr | match |
| Standard cost before | ₹2,300.00/unit | ₹2,300.00/unit | match |
| Standard cost after (4 hrs x ₹10 more) | ₹2,340.00/unit | ₹2,340.00/unit | match |

## 16 · Conservation — no overhead is created or lost

**Module 3 — Invariant** · 3 checks, all pass

> Whatever the apportionment bases and however the service departments are resolved, the production departments between them must absorb exactly the overhead the factory incurred.

| Check | Published answer | FactoryOS | |
|---|---:|---:|:--|
| Cloth Manufacturing Company — absorbed equals incurred | ₹60,000.00 | ₹60,000.00 | match |
| Classroom Exercise Co. (Depts A, B, X) — absorbed equals incurred | ₹23,000.00 | ₹23,000.00 | match |
| Reciprocal Services Plant — absorbed equals incurred | ₹50,000.00 | ₹50,000.00 | match |

---

## Notes on the three that are not on any slide

**Reciprocal service departments.** The textbook re-apportions on a fixed ratio, which only works
when service departments serve production and nothing else. The case here has a canteen feeding
the maintenance crew while maintenance services the canteen, so no ratio exists. The expected
figures are hand-solved from `C = 10,000 + 0.10M` and `M = 6,000 + 0.20C` and asserted against the
engine's Gaussian elimination.

**The chain holds.** Raise one overhead pool and nothing else; the absorption rate, the overhead
per unit and the standard cost must all move together. This is the integration claim the whole
project rests on, checked rather than asserted.

**Conservation.** Whatever the apportionment bases and however the service departments resolve,
the production departments between them must absorb exactly the overhead the factory incurred —
nothing created, nothing stranded. It holds across all three overhead fixtures.
