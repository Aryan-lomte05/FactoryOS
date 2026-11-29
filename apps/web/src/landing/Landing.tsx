/**
 * The landing page.
 *
 * One story, told once: a bench in pieces, each piece carrying a cost, and
 * the cost sheet assembling beside it as the bench does. It ends on the only
 * sentence this project needs -- 2,300, and every rupee traced.
 *
 * Lenis carries the scroll, GSAP pins the assembly section, and the figures
 * are the engine's own, computed on mount from Sir's bench. Nothing on this
 * page is a mock-up: if the engine changed, this page would change with it.
 */

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, Check, Github, X } from 'lucide-react';
import { formatINR, runOverheads, standardCostOf } from '@factoryos/engine';
import { benchFactory, checkPasses, runProofs, summarise } from '@factoryos/proof';
import { Forge } from '../components/Forge';
import { Bench3D } from './Bench3D';
import { LedgerCard } from './LedgerCard';
import './landing.css';

gsap.registerPlugin(ScrollTrigger);

export function Landing(): ReactElement {
  const scope = useRef<HTMLDivElement>(null);
  const assembly = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const [step, setStep] = useState(0);

  /* The figures: computed, not written. */
  const bench = useMemo(() => standardCostOf(benchFactory, 'PRD-BENCH', runOverheads(benchFactory)), []);
  const cases = useMemo(() => runProofs(), []);
  const proof = useMemo(() => summarise(cases), [cases]);

  /* ---- smooth scroll ---------------------------------------------------- */

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reduced) return;

    const lenis = new Lenis({ duration: 1.15, smoothWheel: true });
    let frame = 0;
    const raf = (time: number): void => {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    };
    frame = requestAnimationFrame(raf);
    lenis.on('scroll', ScrollTrigger.update);

    return () => {
      cancelAnimationFrame(frame);
      lenis.destroy();
    };
  }, []);

  /* ---- the pinned assembly ---------------------------------------------- */

  useEffect(() => {
    const el = assembly.current;
    if (!el) return;

    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: el,
        start: 'top top',
        end: '+=320%',
        pin: '.assembly-stage',
        scrub: true,
        onUpdate: (self) => {
          progress.current = self.progress;
          // Four beats: material, labour, overhead, the total.
          setStep(Math.min(3, Math.floor(self.progress * 4.0)));
        },
      });

      // The hero is deliberately not animated here. Anything above the fold
      // is entered by CSS (see .hero .rise in landing.css), so the headline
      // cannot be left invisible if GSAP fails to load or a trigger misfires.
      // Below the fold: a short lift on approach. Only position moves -- the
      // content is never hidden, so a trigger that misfires costs nothing.
      gsap.utils.toArray<HTMLElement>('.rise').forEach((node) => {
        if (node.closest('.hero')) return;
        gsap.from(node, {
          y: 28,
          duration: 0.9,
          ease: 'power3.out',
          scrollTrigger: { trigger: node, start: 'top 86%' },
        });
      });
    }, scope);

    return () => ctx.revert();
  }, []);

  const rows = [
    { label: 'Direct material', value: bench.materialCost.value, note: 'teak, fasteners, polish', colour: 'var(--el-material)' },
    { label: 'Direct labour', value: bench.labourCost.value, note: '4.0 hours at ₹100', colour: 'var(--el-labour)' },
    { label: 'Manufacturing overhead', value: bench.overheadCost.value, note: '4.0 hours at ₹50', colour: 'var(--el-overhead)' },
  ];

  return (
    <div className="landing" ref={scope}>
      <div className="floor" aria-hidden="true" />

      {/* ---- nav ---------------------------------------------------------- */}

      <header className="lnav">
        <span className="lnav-brand">
          <span className="rail-mark" aria-hidden="true" />
          <span>
            FACTORY<em>OS</em>
          </span>
        </span>
        <nav className="lnav-links">
          <a href="#assembly">The bench</a>
          <a href="#chain">The chain</a>
          <a href="#proof">Proof</a>
          <a
            href="https://github.com/Aryan-lomte05/FactoryOS"
            target="_blank"
            rel="noreferrer"
            aria-label="Source on GitHub"
          >
            <Github size={15} />
          </a>
          <Link to="/app" className="lnav-cta">
            Open the console <ArrowRight size={13} />
          </Link>
        </nav>
      </header>

      {/* ---- hero ---------------------------------------------------------- */}

      <section className="hero">
        <div className="hero-sky" aria-hidden="true">
          <Forge intensity={0.95} veins={0.9} embers={1} focus={[0.8, 0.5]} scale={0.5} />
        </div>
        <div className="hero-copy">
          <h1 className="hero-title display rise">
            Cost,
            <br />
            <span className="hero-traced">traced.</span>
          </h1>
          <p className="hero-lede rise">
            Every factory knows what it spent. Almost none can say, line by line, <em>why</em>. FactoryOS
            starts from what a product is made of and ends with why it cost more than it should &mdash; and
            every figure on screen opens to show the formula and the inputs that produced it.
          </p>
          <div className="hero-cta rise">
            <Link to="/app" className="btn btn-primary btn-md">
              Open the console <ArrowRight size={14} />
            </Link>
            <Link to="/app/proof" className="btn btn-ghost btn-md">
              See it reproduce {proof.cases} textbook problems
            </Link>
          </div>
          <p className="hero-sub rise">
            Built on Modules 3, 4 and 5. Runs entirely offline. {proof.checks} checks, {proof.passed} passing.
          </p>
        </div>
        <div className="hero-ledger rise">
          <LedgerCard of={bench.standardCost} title="Teak bench, standard cost per unit" cite="Module 3 · slides 19–21" />
        </div>
      </section>

      {/* ---- the pinned assembly -------------------------------------------- */}

      <section className="assembly" id="assembly" ref={assembly}>
        <div className="assembly-stage">
          <div className="assembly-grid">
            <div className="assembly-canvas">
              <Bench3D progress={() => progress.current} />
              <p className="assembly-caption mono">
                {step < 3 ? 'ASSEMBLING…' : 'ASSEMBLED'} &middot; TEAK BENCH &middot; MODULE 3, SLIDES 19–21
              </p>
            </div>

            <div className="assembly-sheet">
              <p className="assembly-q">What should one bench cost?</p>
              <h2 className="assembly-title serif">
                A bill of materials and a routing. Nothing else is entered.
              </h2>

              <div className="sheet">
                {rows.map((r, i) => (
                  <div key={r.label} className={`sheet-row ${i <= step ? 'on' : ''}`}>
                    <span className="sheet-swatch" style={{ background: r.colour }} />
                    <span className="sheet-label">
                      {r.label}
                      <em>{r.note}</em>
                    </span>
                    <span className="sheet-value num">{formatINR(r.value, { dp: 0 })}</span>
                  </div>
                ))}

                <div className={`sheet-row sheet-total ${step >= 3 ? 'on' : ''}`}>
                  <span className="sheet-swatch" style={{ background: 'var(--ingot)' }} />
                  <span className="sheet-label">Standard cost per bench</span>
                  <span className="sheet-value num">{formatINR(bench.standardCost.value, { dp: 0 })}</span>
                </div>
              </div>

              <p className={`assembly-punch serif ${step >= 3 ? 'on' : ''}`}>
                &#8377;2,300. Every rupee traced.
              </p>

              <p className="assembly-note">
                The overhead line is not typed in. It is the Bench Works pool of &#8377;1,00,000 spread
                over 2,000 budgeted hours &mdash; &#8377;50 an hour &mdash; picked up by each routing step.
                Change the factory rent and this figure moves.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ---- the chain -------------------------------------------------------- */}

      <section className="chain" id="chain">
        <div className="chain-head">
          <h2 className="section-title display rise">The chain</h2>
          <p className="chain-lede rise">
            Three modules are usually taught as three unrelated techniques. They are not. Each one is the
            input to the next, and FactoryOS wires them into a single calculation &mdash; so moving any
            input moves every figure downstream of it, and nothing else.
          </p>
        </div>

        <ol className="chain-list">
          {[
            {
              n: '01',
              t: 'Overhead ledger',
              d: 'Allocation, apportionment on floor area or horsepower or machine value, re-apportionment of the service departments.',
              o: 'an absorption rate per department',
            },
            {
              n: '02',
              t: 'Bill of materials and routing',
              d: 'What the product is made of and what is done to it. Sub-assemblies explode; expected scrap grosses the quantity up.',
              o: 'a standard cost per unit',
            },
            {
              n: '03',
              t: 'The period',
              d: 'Stock movements, work in progress, scrap sold, finished goods. The ladder from prime cost to cost of sales.',
              o: 'a cost sheet',
            },
            {
              n: '04',
              t: 'Price and volume',
              d: 'Contribution, P/V ratio, and the volume at which fixed costs are finally recovered. With several products, the mix decides it.',
              o: 'break-even and margin of safety',
            },
            {
              n: '05',
              t: 'What actually happened',
              d: 'Actual quantities and rates, flexed to the output achieved, split so each gap names one cause.',
              o: 'variances, and what to do about them',
            },
          ].map((s) => (
            <li key={s.n} className="chain-item rise">
              <span className="chain-n mono">{s.n}</span>
              <div>
                <h3 className="chain-t">{s.t}</h3>
                <p className="chain-d">{s.d}</p>
                <p className="chain-o">
                  <ArrowRight size={12} /> {s.o}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* ---- the law ------------------------------------------------------------ */}

      <section className="law">
        <div className="law-inner rise">
          <h2 className="law-title serif">No number is a dead end.</h2>
          <p className="law-body">
            The engine never returns a bare number. It returns a figure carrying the formula that made
            it, the figures that fed it, and &mdash; at the bottom of every trace &mdash; the record it was
            read from: a bill of materials line, a routing step, an entry in the overhead ledger.
          </p>
          <p className="law-body">
            So &ldquo;click any number to see where it came from&rdquo; is not a feature that was added
            afterwards. It is a consequence of the type. A figure that cannot explain itself cannot reach
            the screen, because there is no way to construct one.
          </p>
          <pre className="law-code mono">{`interface Traced {
  value:    number
  formula?: string      // "Prime cost + Factory overhead"
  inputs:   Traced[]    // the figures that fed it
  source?:  SourceRef   // at a leaf: the record it came from
}`}</pre>
        </div>
      </section>

      {/* ---- proof ---------------------------------------------------------------- */}

      <section className="proof-strip" id="proof">
        <div className="rise">
          <h2 className="section-title display">It reproduces the textbook.</h2>
          <p className="chain-lede">
            Every problem worked through in class, executed against this engine in your browser and
            checked against the answer on the slide. Not a screenshot of a test run &mdash; the test run.
          </p>
          <ol className="proof-cases">
            {cases.slice(0, 7).map((c) => {
              const passed = c.checks.filter(checkPasses).length;
              const ok = passed === c.checks.length;
              return (
                <li key={c.id} className="proof-case">
                  <span className={ok ? 'proof-case-ok' : 'proof-case-bad'} aria-label={ok ? 'passes' : 'fails'}>
                    {ok ? <Check size={14} strokeWidth={2.4} /> : <X size={14} strokeWidth={2.4} />}
                  </span>
                  <span className="proof-case-title">{c.title}</span>
                  <span className="proof-case-cite mono">
                    {c.module} · {c.slide}
                  </span>
                  <span className="proof-case-n num">
                    {passed}/{c.checks.length}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="proof-tally">
            {cases.length > 7 ? `…and ${cases.length - 7} more. ` : ''}
            {proof.checks} checks in all: <strong>{proof.passed} passing</strong>
            {proof.failed > 0 ? (
              <>
                , <strong className="proof-tally-bad">{proof.failed} failing</strong>
              </>
            ) : (
              ', none failing'
            )}
            .
          </p>
          <Link to="/app/proof" className="btn btn-primary btn-md">
            Run them now <ArrowRight size={14} />
          </Link>
        </div>
      </section>

      {/* ---- footer ----------------------------------------------------------------- */}

      <footer className="lfoot">
        <div>
          <p className="lfoot-brand">
            FACTORY<em>OS</em>
          </p>
          <p className="lfoot-tag serif">Cost, traced.</p>
        </div>
        <div className="lfoot-links">
          <Link to="/app">Console</Link>
          <Link to="/app/proof">Proof</Link>
          <a href="https://github.com/Aryan-lomte05/FactoryOS" target="_blank" rel="noreferrer">
            Source
          </a>
        </div>
        <p className="lfoot-note">
          Built for FCA IA2 on Modules 3, 4 and 5. Runs offline; the AI layer degrades to the engine&rsquo;s
          own output when there is no network.
        </p>
      </footer>
    </div>
  );
}
