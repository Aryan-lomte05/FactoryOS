/**
 * The duplicate book's sheets, painted onto canvases for the 3D hero.
 *
 * Two printed forms. The original carries the answer, as a clerk would write
 * it: the bench's cost per unit, its three elements, the amount in words. The
 * copy underneath carries the same voucher with the working written through
 * in carbon: the engine's own trace, numbered line by line.
 *
 * Every figure painted here is read from the Traced tree handed in. Nothing
 * is typed.
 */

import { format, walk, type Traced } from '@factoryos/engine';
import { plain, rupeesInWords } from '../components/text';

export const SHEET_W = 1400;
export const SHEET_H = 1866;

const INK = '#26221b';
const INK_SOFT = 'rgba(38, 34, 27, 0.55)';
const PAPER = '#fbf8f1';
const COPY = '#f2dfd6';
const CARBON = '#3430a6';
const BALLPOINT = '#1d2a6b';
const STAMP_GREEN = '#19733f';
const STAMP_RED = '#bf2a20';

const DISPLAY = "'Bricolage Grotesque Variable'";
const SANS = "'Schibsted Grotesk Variable'";
const MONO = "'Spline Sans Mono Variable'";
const M = 96;

export interface SheetData {
  readonly total: Traced;
  readonly factory: string;
  readonly cite: string;
  readonly checks: number;
  readonly passed: number;
}

/** Wait for the faces the sheets are printed in, so a texture never ships in a fallback. */
export async function fontsReady(): Promise<void> {
  if (!('fonts' in document)) return;
  await Promise.all([
    document.fonts.load(`700 40px ${DISPLAY}`),
    document.fonts.load(`500 30px ${SANS}`),
    document.fonts.load(`italic 500 30px ${SANS}`),
    document.fonts.load(`500 30px ${MONO}`),
  ]).catch(() => undefined);
}

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = SHEET_W;
  c.height = SHEET_H;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

function font(ctx: CanvasRenderingContext2D, spec: string, condensed = false): void {
  ctx.font = spec;
  const stretchable = ctx as CanvasRenderingContext2D & { fontStretch?: string };
  if ('fontStretch' in ctx) stretchable.fontStretch = condensed ? 'condensed' : 'normal';
}

/** Paper fibre: a few thousand faint flecks, seeded so both sheets differ. */
function fibre(ctx: CanvasRenderingContext2D, base: string, seed: number): void {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SHEET_W, SHEET_H);
  let s = seed;
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * SHEET_W;
    const y = rnd() * SHEET_H;
    ctx.fillStyle = `rgba(90, 70, 40, ${0.018 + rnd() * 0.03})`;
    ctx.fillRect(x, y, 1 + rnd() * 2.5, 1);
  }
}

function rule(ctx: CanvasRenderingContext2D, y: number, weight: number, color = INK): void {
  ctx.fillStyle = color;
  ctx.fillRect(M, y, SHEET_W - M * 2, weight);
}

/** The pre-printed head of the form, identical on the original and the copy. */
function printedHead(ctx: CanvasRenderingContext2D, ink: string, column: string): number {
  ctx.fillStyle = CARBON;
  ctx.fillRect(M, M + 6, 46, 46);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(M + 10, M + 16, 46, 46);

  ctx.fillStyle = ink;
  font(ctx, `760 66px ${DISPLAY}`, true);
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('FACTORYOS', M + 80, M + 58);

  font(ctx, `680 46px ${DISPLAY}`, true);
  ctx.textAlign = 'right';
  ctx.fillText('COST VOUCHER', SHEET_W - M, M + 56);
  ctx.textAlign = 'left';

  rule(ctx, M + 92, 5, ink);
  rule(ctx, M + 102, 1.5, ink);

  const y = M + 168;
  font(ctx, `600 25px ${SANS}`);
  ctx.fillStyle = ink;
  ctx.fillText('No.', M, y);
  ctx.fillText('Factory', M + 300, y);
  ctx.fillText('Ref.', SHEET_W - M - 330, y);
  ctx.fillStyle = column;
  ctx.fillRect(M + 52, y + 8, 200, 1.5);
  ctx.fillRect(M + 400, y + 8, SHEET_W - M * 2 - 400 - 360, 1.5);
  ctx.fillRect(SHEET_W - M - 270, y + 8, 270, 1.5);

  const hy = M + 250;
  ctx.fillStyle = ink;
  ctx.fillRect(M, hy - 44, SHEET_W - M * 2, 2);
  font(ctx, `680 28px ${DISPLAY}`, true);
  ctx.fillText('PARTICULARS', M + 78, hy - 10);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT  ₹', SHEET_W - M - 12, hy - 10);
  ctx.textAlign = 'left';
  ctx.fillRect(M, hy + 4, SHEET_W - M * 2, 2);
  ctx.fillStyle = column;
  ctx.fillRect(SHEET_W - M - 300, hy - 44, 1.5, SHEET_H - hy - 330);
  ctx.fillRect(M + 56, hy - 44, 1.5, SHEET_H - hy - 330);
  return hy + 4;
}

function headEntries(ctx: CanvasRenderingContext2D, data: SheetData, color: string): void {
  const y = M + 162;
  ctx.fillStyle = color;
  font(ctx, `500 30px ${MONO}`);
  ctx.fillText('0001', M + 64, y);
  ctx.fillText(fit(ctx, data.factory, SHEET_W - M * 2 - 420 - 360), M + 410, y);
  font(ctx, `500 24px ${MONO}`);
  ctx.fillText(fit(ctx, data.cite, 260), SHEET_W - M - 262, y);
}

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > width) t = t.slice(0, -1);
  return `${t}…`;
}

function amount(node: Traced): string {
  return format(node).replace('₹', '').replace(/\/unit$/, '');
}

/* ------------------------------------------------------------------ original */

export function paintOriginal(data: SheetData): HTMLCanvasElement {
  const [c, ctx] = canvas();
  fibre(ctx, PAPER, 7);
  let y = printedHead(ctx, INK, 'rgba(38, 34, 27, 0.3)');
  headEntries(ctx, data, BALLPOINT);

  const lines: Array<{ label: string; node: Traced; strong?: boolean }> = [
    { label: plain(data.total.label), node: data.total, strong: true },
    ...data.total.inputs.map((n) => ({ label: `    ${plain(n.label)}`, node: n })),
  ];

  y += 78;
  for (const [i, l] of lines.entries()) {
    ctx.fillStyle = INK_SOFT;
    font(ctx, `500 22px ${MONO}`);
    ctx.textAlign = 'right';
    ctx.fillText(String(i + 1), M + 42, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = BALLPOINT;
    font(ctx, `${l.strong ? 600 : 500} 33px ${SANS}`);
    ctx.fillText(fit(ctx, l.label, SHEET_W - M * 2 - 420), M + 78, y);
    font(ctx, `500 34px ${MONO}`);
    ctx.textAlign = 'right';
    if (!l.strong) ctx.fillText(amount(l.node), SHEET_W - M - 14, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(38, 34, 27, 0.14)';
    ctx.fillRect(M, y + 24, SHEET_W - M * 2, 1.5);
    y += 76;
  }

  y += 40;
  ctx.fillStyle = INK;
  ctx.fillRect(SHEET_W - M - 300, y - 52, 300, 2.5);
  font(ctx, `680 30px ${DISPLAY}`, true);
  ctx.fillText('TOTAL', M + 78, y);
  ctx.fillStyle = BALLPOINT;
  font(ctx, `650 52px ${MONO}`);
  ctx.textAlign = 'right';
  ctx.fillText(amount(data.total), SHEET_W - M - 14, y + 6);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.fillRect(SHEET_W - M - 300, y + 26, 300, 2.5);
  ctx.fillRect(SHEET_W - M - 300, y + 34, 300, 2.5);

  y += 120;
  ctx.fillStyle = INK;
  font(ctx, `600 25px ${SANS}`);
  ctx.fillText('Amount in words', M, y);
  ctx.fillStyle = INK_SOFT;
  ctx.fillRect(M + 230, y + 8, SHEET_W - M * 2 - 230, 1.5);
  ctx.fillStyle = BALLPOINT;
  font(ctx, `italic 500 31px ${SANS}`);
  ctx.fillText(fit(ctx, rupeesInWords(data.total.value), SHEET_W - M * 2 - 250), M + 244, y - 4);

  const ok = data.passed === data.checks;
  stamp(
    ctx,
    M + 300,
    SHEET_H - 470,
    ok ? `${data.passed}/${data.checks} CHECKS PASS` : `${data.checks - data.passed} CHECKS FAILING`,
    ok ? STAMP_GREEN : STAMP_RED,
  );

  const sy = SHEET_H - 250;
  ctx.fillStyle = INK_SOFT;
  ctx.fillRect(M, sy, 420, 1.5);
  ctx.fillRect(SHEET_W - M - 420, sy, 420, 1.5);
  ctx.fillStyle = INK;
  font(ctx, `500 23px ${SANS}`);
  ctx.fillText('Prepared by', M, sy + 34);
  ctx.textAlign = 'right';
  ctx.fillText('Checked against the slides', SHEET_W - M, sy + 34);
  ctx.textAlign = 'left';
  ctx.fillStyle = BALLPOINT;
  font(ctx, `500 30px ${MONO}`);
  ctx.fillText('the engine', M + 8, sy - 14);

  ctx.fillStyle = INK;
  font(ctx, `680 30px ${DISPLAY}`, true);
  ctx.textAlign = 'right';
  ctx.fillText('LIFT THIS CORNER FOR THE WORKING', SHEET_W - M - 64, SHEET_H - 96);
  ctx.textAlign = 'left';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(SHEET_W - M - 52, SHEET_H - 112);
  ctx.quadraticCurveTo(SHEET_W - M + 6, SHEET_H - 112, SHEET_W - M + 18, SHEET_H - 64);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(SHEET_W - M + 4, SHEET_H - 78);
  ctx.lineTo(SHEET_W - M + 18, SHEET_H - 62);
  ctx.lineTo(SHEET_W - M + 30, SHEET_H - 82);
  ctx.stroke();

  return c;
}

function stamp(ctx: CanvasRenderingContext2D, cx: number, cy: number, text: string, color: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.07);
  font(ctx, `760 50px ${DISPLAY}`, true);
  const w = ctx.measureText(text).width + 60;
  const h = 92;
  ctx.globalAlpha = 0.86;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 6;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.lineWidth = 2;
  ctx.strokeRect(-w / 2 + 9, -h / 2 + 9, w - 18, h - 18);
  ctx.textAlign = 'center';
  ctx.fillText(text, 0, 17);
  ctx.globalCompositeOperation = 'destination-out';
  let s = 31;
  for (let i = 0; i < 420; i++) {
    s = (s * 16807) % 2147483647;
    const x = (s / 2147483647 - 0.5) * w;
    s = (s * 16807) % 2147483647;
    const yy = (s / 2147483647 - 0.5) * h;
    ctx.globalAlpha = 0.5;
    ctx.fillRect(x, yy, 3, 2);
  }
  ctx.restore();
}

/* ---------------------------------------------------------------------- copy */

interface WorkLine {
  readonly node: Traced;
  readonly depth: number;
}

function workLines(root: Traced, max: number): WorkLine[] {
  const lines: WorkLine[] = [];
  walk(root, (node, depth) => {
    if (depth >= 1 && depth <= 2 && lines.length < max) lines.push({ node, depth });
  });
  return lines;
}

/** Carbon writes slightly soft and slightly doubled: draw it twice, offset. */
function carbonText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.globalAlpha = 0.26;
  ctx.fillText(text, x + 1.4, y + 1.1);
  ctx.globalAlpha = 0.92;
  ctx.fillText(text, x, y);
  ctx.globalAlpha = 1;
}

export function paintCopy(data: SheetData): HTMLCanvasElement {
  const [c, ctx] = canvas();
  fibre(ctx, COPY, 19);
  const printed = 'rgba(120, 52, 44, 0.85)';
  let y = printedHead(ctx, printed, 'rgba(120, 52, 44, 0.32)');
  headEntries(ctx, data, CARBON);

  ctx.save();
  ctx.fillStyle = 'rgba(120, 52, 44, 0.1)';
  font(ctx, `760 170px ${DISPLAY}`, true);
  ctx.textAlign = 'center';
  ctx.translate(SHEET_W / 2, SHEET_H / 2 + 60);
  ctx.rotate(-0.5);
  ctx.fillText('DUPLICATE', 0, 0);
  ctx.restore();

  const lines = workLines(data.total, 16);
  y += 70;
  ctx.fillStyle = CARBON;
  for (const [i, l] of lines.entries()) {
    font(ctx, `500 20px ${MONO}`);
    ctx.textAlign = 'right';
    carbonText(ctx, String(i + 1).padStart(2, '0'), M + 44, y);
    ctx.textAlign = 'left';
    const indent = M + 78 + (l.depth - 1) * 36;
    const top = l.depth === 1;
    font(ctx, `${top ? 650 : 500} ${top ? 30 : 26}px ${SANS}`);
    carbonText(ctx, fit(ctx, plain(l.node.label), SHEET_W - M - 340 - indent), indent, y);
    font(ctx, `${top ? 600 : 500} ${top ? 31 : 26}px ${MONO}`);
    ctx.textAlign = 'right';
    carbonText(ctx, amount(l.node), SHEET_W - M - 14, y);
    ctx.textAlign = 'left';
    if (l.node.formula) {
      font(ctx, `400 18px ${MONO}`);
      ctx.globalAlpha = 0.72;
      ctx.fillText(fit(ctx, `= ${plain(l.node.formula)}`, SHEET_W - M - 340 - indent), indent, y + 27);
      ctx.globalAlpha = 1;
    }
    y += l.node.formula ? 82 : 58;
  }

  y = Math.max(y + 40, SHEET_H - 330);
  ctx.fillStyle = printed;
  font(ctx, `680 30px ${DISPLAY}`, true);
  ctx.fillText('TOTAL', M + 78, y);
  ctx.fillStyle = CARBON;
  font(ctx, `650 52px ${MONO}`);
  ctx.textAlign = 'right';
  carbonText(ctx, amount(data.total), SHEET_W - M - 14, y + 6);
  ctx.textAlign = 'left';
  ctx.fillRect(SHEET_W - M - 300, y - 52, 300, 2.5);
  ctx.fillRect(SHEET_W - M - 300, y + 26, 300, 2.5);
  ctx.fillRect(SHEET_W - M - 300, y + 34, 300, 2.5);

  ctx.fillStyle = printed;
  font(ctx, `500 23px ${SANS}`);
  ctx.fillText(fit(ctx, `= ${plain(data.total.formula ?? '')}`, SHEET_W - M * 2), M, y + 110);
  ctx.fillText(`Source: ${plain(data.total.cite ?? data.cite)}`, M, y + 148);

  return c;
}
