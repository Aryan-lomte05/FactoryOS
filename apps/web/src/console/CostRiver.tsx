/**
 * The cost river: where the rupees go, drawn as one picture.
 *
 * Elements of cost on the left (material, labour, overhead) flow into the
 * products that absorb them; each product flows out as its standard cost of
 * the plan, and as the revenue it earns above that cost. Ribbon width is
 * rupees, so the shape of a factory's cost is visible before a figure is read.
 *
 * Drawn as inline SVG from the same plant result the figures beside it come
 * from, so a ribbon and a number cannot disagree.
 */

import { type ReactElement } from 'react';
import { formatINR, type PlantResult } from '@factoryos/engine';

const W = 960;
const H = 300;
const NODE_W = 12;
const GAP = 16;
const PAD_Y = 10;
const COL_X = [150, 455, 745] as const;

const ELEMENTS = [
  { key: 'material', label: 'Material', colour: 'var(--el-material)' },
  { key: 'labour', label: 'Labour', colour: 'var(--el-labour)' },
  { key: 'overhead', label: 'Overhead', colour: 'var(--el-overhead)' },
] as const;

type ElementKey = (typeof ELEMENTS)[number]['key'];

interface Flow {
  readonly id: string;
  readonly name: string;
  readonly byElement: Record<ElementKey, number>;
  readonly cost: number;
  readonly revenue: number;
}

function ribbon(x0: number, y0: number, x1: number, y1: number, h: number): string {
  const xm = (x0 + x1) / 2;
  return (
    `M ${x0} ${y0} C ${xm} ${y0}, ${xm} ${y1}, ${x1} ${y1} ` +
    `L ${x1} ${y1 + h} C ${xm} ${y1 + h}, ${xm} ${y0 + h}, ${x0} ${y0 + h} Z`
  );
}

export function CostRiver({ plant }: { plant: PlantResult }): ReactElement | null {
  const flows: Flow[] = plant.products.map((p) => {
    const byElement = {
      material: p.standard.materialCost.value * p.units,
      labour: p.standard.labourCost.value * p.units,
      overhead: p.standard.overheadCost.value * p.units,
    };
    return {
      id: p.productId,
      name: p.productName,
      byElement,
      cost: byElement.material + byElement.labour + byElement.overhead,
      revenue: p.revenue.value,
    };
  });

  const totals: Record<ElementKey, number> = { material: 0, labour: 0, overhead: 0 };
  for (const f of flows) for (const e of ELEMENTS) totals[e.key] += f.byElement[e.key];

  const totalCost = flows.reduce((a, f) => a + f.cost, 0);
  const totalAbove = flows.reduce((a, f) => a + Math.max(0, f.revenue - f.cost), 0);
  const middleTotal = flows.reduce((a, f) => a + Math.max(f.cost, f.revenue), 0);
  const biggest = Math.max(totalCost, middleTotal, totalCost + totalAbove);
  if (biggest <= 0) return null;

  const columnGaps = Math.max(ELEMENTS.length, flows.length, 2) - 1;
  const scale = (H - PAD_Y * 2 - GAP * columnGaps) / biggest;

  /* ---- node positions, stacked and centred in each column -------------- */

  const stack = (values: number[]): number[] => {
    const heights = values.map((v) => v * scale);
    const used = heights.reduce((a, h) => a + h, 0) + GAP * (values.length - 1);
    let y = (H - used) / 2;
    return heights.map((h) => {
      const top = y;
      y += h + GAP;
      return top;
    });
  };

  const elTop = stack(ELEMENTS.map((e) => totals[e.key]));
  const prodTop = stack(flows.map((f) => Math.max(f.cost, f.revenue)));
  const outValues = totalAbove > 0 ? [totalCost, totalAbove] : [totalCost];
  const outTop = stack(outValues);

  /* ---- ribbons: element -> product ---------------------------------------- */

  const elCursor = [...elTop];
  const inbound = flows.map((f, pi) => {
    let y = prodTop[pi] ?? 0;
    return ELEMENTS.map((e, ei) => {
      const h = f.byElement[e.key] * scale;
      const y0 = elCursor[ei] ?? 0;
      elCursor[ei] = y0 + h;
      const y1 = y;
      y += h;
      return { key: `${e.key}-${f.id}`, d: ribbon(COL_X[0] + NODE_W, y0, COL_X[1], y1, h), colour: e.colour, h, title: `${e.label} into ${f.name}: ${formatINR(f.byElement[e.key])}` };
    });
  });

  /* ---- ribbons: product -> standard cost / revenue above it --------------- */

  const outCursor = [...outTop];
  const outbound = flows.flatMap((f, pi) => {
    const top = prodTop[pi] ?? 0;
    const costH = f.cost * scale;
    const aboveH = Math.max(0, f.revenue - f.cost) * scale;
    const parts = [
      { key: `cost-${f.id}`, y0: top, h: costH, to: 0, colour: 'var(--accent)', title: `${f.name} at standard cost: ${formatINR(f.cost)}` },
    ];
    if (aboveH > 0) {
      parts.push({ key: `above-${f.id}`, y0: top + costH, h: aboveH, to: 1, colour: 'var(--ingot)', title: `${f.name} revenue above standard cost: ${formatINR(f.revenue - f.cost)}` });
    }
    return parts.map((p) => {
      const y1 = outCursor[p.to] ?? 0;
      outCursor[p.to] = y1 + p.h;
      return { ...p, d: ribbon(COL_X[1] + NODE_W, p.y0, COL_X[2], y1, p.h) };
    });
  });

  const outLabels = [
    { label: 'Standard cost of the plan', value: totalCost, colour: 'var(--accent)' },
    { label: 'Revenue above standard cost', value: totalAbove, colour: 'var(--ingot)' },
  ];

  return (
    <svg className="river" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cost flowing from elements, through products, to standard cost and revenue">
      <defs>
        <clipPath id="river-reveal">
          <rect className="river-reveal" x="0" y="0" width={W} height={H} />
        </clipPath>
      </defs>

      <g clipPath="url(#river-reveal)">
        {inbound.flat().map((r) =>
          r.h > 0.2 ? (
            <path key={r.key} className="river-rib" d={r.d} fill={r.colour}>
              <title>{r.title}</title>
            </path>
          ) : null,
        )}
        {outbound.map((r) =>
          r.h > 0.2 ? (
            <path key={r.key} className="river-rib" d={r.d} fill={r.colour}>
              <title>{r.title}</title>
            </path>
          ) : null,
        )}
      </g>

      {/* nodes and labels */}
      {ELEMENTS.map((e, i) => (
        <g key={e.key}>
          <rect className="river-node" x={COL_X[0]} y={elTop[i]} width={NODE_W} height={Math.max(1, totals[e.key] * scale)} fill={e.colour} rx="2" />
          <text className="river-label" x={COL_X[0] - 12} y={(elTop[i] ?? 0) + (totals[e.key] * scale) / 2 - 2} textAnchor="end">
            {e.label}
          </text>
          <text className="river-value" x={COL_X[0] - 12} y={(elTop[i] ?? 0) + (totals[e.key] * scale) / 2 + 13} textAnchor="end">
            {formatINR(totals[e.key], { dp: 0 })}
          </text>
        </g>
      ))}

      {flows.map((f, i) => {
        const h = Math.max(f.cost, f.revenue) * scale;
        const top = prodTop[i] ?? 0;
        return (
          <g key={f.id}>
            <rect className="river-node" x={COL_X[1]} y={top} width={NODE_W} height={Math.max(1, h)} fill="var(--text)" rx="2" />
            <text className="river-label" x={COL_X[1] + NODE_W / 2} y={top - 6} textAnchor="middle">
              {f.name}
            </text>
          </g>
        );
      })}

      {outValues.map((v, i) => {
        const o = outLabels[i];
        const top = outTop[i] ?? 0;
        if (!o) return null;
        return (
          <g key={o.label}>
            <rect className="river-node" x={COL_X[2]} y={top} width={NODE_W} height={Math.max(1, v * scale)} fill={o.colour} rx="2" />
            <text className="river-label" x={COL_X[2] + NODE_W + 12} y={top + (v * scale) / 2 - 2}>
              {o.label}
            </text>
            <text className="river-value" x={COL_X[2] + NODE_W + 12} y={top + (v * scale) / 2 + 13}>
              {formatINR(v, { dp: 0 })}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
