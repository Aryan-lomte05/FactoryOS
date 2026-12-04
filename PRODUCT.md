# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: Ranjan Sir and the FCA IA2 panel, watching a live demo or viva on a laptop or projector, judging whether the project is a serious, finished piece of work. Secondary: classmates studying Modules 3, 4 and 5 of cost accounting, using the console to check their own working against the engine.

## Product Purpose

FactoryOS is a cost accounting engine with a console on top. A factory is described once (materials, bill of materials, routing, departments, overheads) and the engine derives everything downstream: overhead absorption rates, standard cost per unit, the cost sheet, break-even and margin of safety, variances, scenarios. Success is a viewer trusting a figure because they can open it and see exactly how it was made.

## Positioning

No number is a dead end. Every figure the engine returns is a `Traced` value carrying its formula, the figures that fed it and, at the leaf, the record it was read from (a BOM line, a routing step, an overhead ledger entry). Clicking any figure on screen opens that derivation. The Proof screen runs the textbook problems from class against the engine live and checks them against the answers on the slides.

## Operating Context

- Demoed in class and at the IA2 viva; runs fully offline (web via Vite, desktop via Electron).
- Course content: Modules 3 (overheads, standard cost, cost sheet), 4 (marginal costing, break-even), 5 (variances).
- Sample factory: Teak & Co. Furniture Works; the teak bench costs ₹2,300 (₹1,700 material, ₹400 labour, ₹200 overhead).
- Indian conventions: rupees, Indian digit grouping (₹1,00,000).

## Capabilities and Constraints

- Screens that must all keep working: Cost flow, Product master, Overheads, Cost sheet, Break-even, Variances, Scenarios, Foreman (AI explainer over Groq / Ollama / offline), Syllabus (BM25 search over the course corpus), Proof (16 problems, 108 checks).
- Workspace actions: multiple factories, new / duplicate / import / export / delete / restore samples, product switching, command palette.
- Backend packages (engine, proof, rag, foreman) are not to be changed by UI work. Only apps/web is redesigned.
- Every figure stays clickable to its trace.

## Brand Commitments

- Name: FactoryOS.
- Tagline: "Cost, traced."
- All other copy may be rewritten freely, without inventing claims.
- No em dashes anywhere in UI copy.
- The user wants real 3D / WebGL presence and a bold, distinctive look; generic dark-dashboard styling, glows, gradient buttons and decorative highlights read as AI slop and are rejected.
- Craft bar reference (level, not look): the SentryNet landing at C:\DeepCytes\SentryNet\frontend.

## Evidence on Hand

- Engine-computed figures for the sample factory (packages/engine, packages/proof).
- 14 proof cases with slide citations (packages/proof).
- Course corpus: 260 passages from Modules 1 to 5, 9 tutorials, the IA2 proposal (packages/rag/data/corpus.json).
- No users, testimonials, customers or deployments exist; none may be claimed.

## Product Principles

1. Show the derivation, not just the answer.
2. Every number on screen is computed, never typed in as decoration.
3. Clarity over density: fold what is not needed now.
4. The textbook is the test: correctness is demonstrated, not asserted.
