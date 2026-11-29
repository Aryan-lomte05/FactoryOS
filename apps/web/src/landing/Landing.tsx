/**
 * The landing page.
 *
 * One object, opened once: a duplicate voucher book on the desk. The original
 * on top states what one teak bench costs. Scroll, or lift the corner, and the
 * original peels back to show the copy underneath, where the same voucher
 * carries the working, written through in carbon. That is the whole product
 * in one gesture: an answer, and under it, how it was made.
 *
 * Below the hero the page stays in the book's material: a working slip whose
 * total is a live figure, the chain as a strip of counterfoils, the law, and
 * the proof register with the engine's verdict stamped on it. Every figure is
 * computed on mount from Sir's bench. Nothing on this page is a mock-up.
 */

import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, Github } from 'lucide-react';
import { runOverheads, standardCostOf } from '@factoryos/engine';
import { benchFactory, checkPasses, runProofs, summarise } from '@factoryos/proof';
import { plain } from '../components/text';
import { DuplicateBook } from './DuplicateBook';
import { LedgerCard } from './LedgerCard';
import type { SheetData } from './sheets';
import { Mark } from '../components/Mark';
import './landing.css';

gsap.registerPlugin(ScrollTrigger);

const REPO = 'https://github.com/Aryan-lomte05/FactoryOS';
const BENCH_CITE = 'Module 3, slides 19 to 21';

const CHAIN = [
  {
    t: 'Overhead ledger',
    d: 'Allocation, then apportionment on floor area, horsepower or machine value, then re-apportionment of the service departments.',
    o: 'an absorption rate per department',
  },
  {
    t: 'Bill of materials and routing',
    d: 'What the product is made of and what is done to it. Sub-assemblies explode; expected scrap grosses the quantity up.',
    o: 'a standard cost per unit',
  },
  {
    t: 'The period',
    d: 'Stock movements, work in progress, scrap sold, finished goods. The ladder from prime cost to cost of sales.',
    o: 'a cost sheet',
  },
  {
    t: 'Price and volume',
    d: 'Contribution, P/V ratio, and the volume at which fixed costs are recovered. With several products, the mix decides it.',
    o: 'break-even and margin of safety',
  },
  {
    t: 'What actually happened',
    d: 'Actual quantities and rates, flexed to the output achieved, split so each gap names one cause.',
    o: 'variances, and what to do about them',
  },
] as const;

export function Landing(): ReactElement {
  const scope = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const peel = useRef(0);

  /* The figures: computed, not written. */
  const bench = useMemo(() => standardCostOf(benchFactory, 'PRD-BENCH', runOverheads(benchFactory)), []);
  const cases = useMemo(() => runProofs(), []);
  const proof = useMemo(() => summarise(cases), [cases]);
  const sheet = useMemo<SheetData>(
    () => ({
      total: bench.standardCost,
      factory: benchFactory.name,
      cite: 'M3 s19 to s21',
      checks: proof.checks,
      passed: proof.passed,
    }),
    [bench, proof],
  );

  /* ---- smooth scroll ------------------------------------------------------ */

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reduced) return;
    const lenis = new Lenis({ duration: 1.1, smoothWheel: true });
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

  /* ---- the peel: the hero holds while the original lifts away ------------- */

  useEffect(() => {
    const el = hero.current;
    if (!el) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reduced) return;
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: el,
        start: 'top top',
        end: '+=115%',
        pin: true,
        scrub: true,
        onUpdate: (self) => {
          peel.current = Math.min(0.94, self.progress * 1.02);
          el.style.setProperty('--peel', String(self.progress));
        },
      });
    }, scope);
    return () => ctx.revert();
  }, []);

  return (
    <div className="landing" ref={scope}>
      {/* ---- nav ----------------------------------------------------------- */}

      <header className="lnav">
        <Link to="/" className="lnav-brand" aria-label="FactoryOS">
          <Mark size={22} className="rail-mark" />
          <span>FACTORYOS</span>
        </Link>
        <nav className="lnav-links" aria-label="Sections">
          <a href="#working">The working</a>
          <a href="#chain">The chain</a>
          <a href="#proof">Proof</a>
          <a href={REPO} target="_blank" rel="noreferrer" aria-label="Source on GitHub">
            <Github size={16} />
          </a>
        </nav>
        <Link to="/app" className="btn btn-primary btn-md lnav-cta">
          Open the console <ArrowRight size={15} />
        </Link>
      </header>

      {/* ---- hero: the duplicate book --------------------------------------- */}

      <section className="hero" ref={hero}>
        <DuplicateBook data={sheet} progress={() => peel.current} />

        <div className="hero-copy">
          <h1 className="hero-title display">
            Cost,
            <br />
            traced.
          </h1>
          <p className="hero-lede">
            Every factory knows what it spent. FactoryOS shows why. It costs a product from what it is made
            of, and every figure it prints opens to the formula, the inputs and the record behind it.
          </p>
          <div className="hero-cta">
            <Link to="/app" className="btn btn-primary btn-md">
              Open the console <ArrowRight size={15} />
            </Link>
            <Link to="/app/proof" className="btn btn-md">
              Run the {proof.cases} textbook problems
            </Link>
          </div>
        </div>

        <p className="hero-hint">
          <span className="hero-hint-text">Scroll, or lift the corner of the voucher, to see the working.</span>
        </p>
      </section>

      {/* ---- the working ------------------------------------------------------ */}

      <section className="sheet-section working" id="working">
        <div className="working-copy">
          <h2 className="section-h display">The answer is on top. The working is underneath.</h2>
          <p className="section-p">
            A bill of materials and a routing are the only things entered for the bench. The overhead line
            is not typed in either: it is the Bench Works pool spread over its budgeted hours, picked up by
            each routing step. Change the factory rent and the bench&rsquo;s cost moves with it.
          </p>
          <p className="section-p">
            This slip is the engine&rsquo;s own trace, numbered the way a clerk numbers a voucher. The total
            at the foot is live.
          </p>
        </div>
        <LedgerCard of={bench.standardCost} title="Teak bench, standard cost per unit" cite={BENCH_CITE} />
      </section>

      {/* ---- the chain: counterfoils ------------------------------------------- */}

      <section className="sheet-section chain" id="chain">
        <div className="chain-head">
          <h2 className="section-h display">One chain, not three chapters.</h2>
          <p className="section-p">
            Modules 3, 4 and 5 are usually taught as unrelated techniques. Each one is the input to the
            next, and FactoryOS wires them into a single calculation: move an input and every figure
            downstream of it moves, and nothing else does.
          </p>
        </div>

        <ol className="stubs">
          {CHAIN.map((s, i) => (
            <li key={s.t} className="stub">
              <span className="stub-n mono">{i + 1}</span>
              <h3 className="stub-t">{s.t}</h3>
              <p className="stub-d">{s.d}</p>
              <p className="stub-o">
                <span className="stub-o-label">gives</span> {s.o}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* ---- the law ------------------------------------------------------------ */}

      <section className="sheet-section law">
        <h2 className="law-title display">No number is a dead end.</h2>
        <div className="law-body">
          <p className="section-p">
            The engine never returns a bare number. It returns a figure carrying the formula that made it,
            the figures that fed it and, at the bottom of every trace, the record it was read from: a bill of
            materials line, a routing step, an entry in the overhead ledger.
          </p>
          <p className="section-p">
            So &ldquo;click any number to see where it came from&rdquo; was not added afterwards. It follows
            from the type. A figure that cannot explain itself cannot reach the screen, because there is no
            way to construct one.
          </p>
        </div>
        <pre className="law-code mono">{`interface Traced {
  value:    number
  formula?: string      // "Prime cost + Factory overhead"
  inputs:   Traced[]    // the figures that fed it
  source?:  SourceRef   // at a leaf: the record it came from
}`}</pre>
      </section>

      {/* ---- proof: the register ------------------------------------------------- */}

      <section className="sheet-section proof-reg" id="proof">
        <div className="proof-reg-head">
          <h2 className="section-h display">It reproduces the textbook.</h2>
          <p className="section-p">
            Every problem worked in class, run against this engine in your browser and checked against the
            answer on the slide. This is the test run itself, not a picture of one.
          </p>
        </div>

        <div className="register">
          <table className="register-table">
            <thead>
              <tr>
                <th scope="col" className="num">No.</th>
                <th scope="col">Problem</th>
                <th scope="col">Where it was taught</th>
                <th scope="col" className="num">Checks</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c, i) => {
                const passed = c.checks.filter(checkPasses).length;
                const ok = passed === c.checks.length;
                return (
                  <tr key={c.id} className={ok ? undefined : 'register-bad'}>
                    <td className="num mono">{String(i + 1).padStart(2, '0')}</td>
                    <td className="register-title">{plain(c.title)}</td>
                    <td className="register-cite">
                      {c.module}, {c.slide.toLowerCase()}
                    </td>
                    <td className="num mono">
                      {passed}/{c.checks.length}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="register-foot">
            <span className={`stamp register-stamp ${proof.failed === 0 ? 'verdict-F' : 'verdict-A'}`}>
              {proof.failed === 0 ? `${proof.passed} of ${proof.checks} pass` : `${proof.failed} failing`}
            </span>
            <Link to="/app/proof" className="btn btn-primary btn-md">
              Run them now <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>

      {/* ---- the back cover ---------------------------------------------------------- */}

      <footer className="lfoot">
        <div className="lfoot-mast">
          <p className="lfoot-brand display">FACTORYOS</p>
          <p className="lfoot-tag">Cost, traced.</p>
        </div>
        <nav className="lfoot-links" aria-label="Footer">
          <Link to="/app">Console</Link>
          <Link to="/app/proof">Proof</Link>
          <Link to="/app/syllabus">Syllabus</Link>
          <a href={REPO} target="_blank" rel="noreferrer">
            Source
          </a>
        </nav>
        <p className="lfoot-note">
          Built for FCA IA2 on Modules 3, 4 and 5. Runs offline; the AI layer falls back to the
          engine&rsquo;s own output when there is no network.
        </p>
      </footer>
    </div>
  );
}
