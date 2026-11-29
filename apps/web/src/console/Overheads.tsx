/**
 * The overhead engine, on screen.
 *
 * Sir's five steps are laid out as five stacked tables, each one the input to
 * the next, so the sequence is visible rather than asserted. The departments
 * are the columns throughout, exactly as he writes them on slides 44 and 48.
 *
 * Step 3 has a second mode the slides do not: when service departments serve
 * each other no fixed ratio exists, and the panel shows the simultaneous
 * equations being solved instead of a ratio being applied.
 */

import { type ReactElement } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Department, Factory, OverheadItem } from '@factoryos/engine';
import { formatINR, productionDepartments, serviceDepartments } from '@factoryos/engine';
import { Figure } from '../components/Figure';
import {
  Button,
  Diagnostics,
  Empty,
  ErrorNote,
  NumberInput,
  Panel,
  Pill,
  Section,
  Select,
  TextInput,
} from '../components/ui';
import { useStore } from '../state/store';
import { useDiagnostics, useFactory, useOverheads } from '../state/derive';

/** The bases Sir uses, plus room for any other the user invents. */
const KNOWN_BASES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'floorArea', label: 'Floor area' },
  { value: 'horsePower', label: 'Horse power' },
  { value: 'machineValue', label: 'Value of machinery' },
  { value: 'electricalPoints', label: 'Electrical points' },
  { value: 'employees', label: 'Number of employees' },
  { value: 'labourHours', label: 'Labour hours' },
  { value: 'machineHours', label: 'Machine hours' },
];

export function Overheads(): ReactElement {
  const factory = useFactory();
  const update = useStore((s) => s.updateFactory);
  const diagnostics = useDiagnostics();
  const oh = useOverheads();

  if (!factory) return <Empty>No factory selected.</Empty>;

  const production = productionDepartments(factory);
  const services = serviceDepartments(factory);
  const departments = factory.departments;

  const basesInUse = Array.from(
    new Set(
      factory.departments
        .flatMap((d) => Object.keys(d.bases))
        .filter((k) => !k.endsWith('__total')),
    ),
  );

  const editDept = (id: string, fn: (d: Department) => Department): void =>
    update((f) => ({ ...f, departments: f.departments.map((d) => (d.id === id ? fn(d) : d)) }));

  const editItem = (id: string, fn: (o: OverheadItem) => OverheadItem): void =>
    update((f) => ({ ...f, overheads: f.overheads.map((o) => (o.id === id ? fn(o) : o)) }));

  return (
    <div className="screen">
      <Section
        title="Overheads"
        lede={
          <>
            Where the rate per hour comes from. Costs that belong to one department are allocated;
            shared costs are apportioned on a base; service departments are re-apportioned into
            production; and what lands there, divided by the hours worked, is the absorption rate
            every routing picks up.
          </>
        }
        actions={
          <Button
            onClick={() =>
              update((f: Factory) => ({
                ...f,
                departments: [
                  ...f.departments,
                  {
                    id: `DEP-${f.departments.length + 1}`,
                    name: `Department ${f.departments.length + 1}`,
                    kind: 'production',
                    bases: {},
                    labourHours: 1000,
                    absorbOn: 'labour-hour',
                  },
                ],
              }))
            }
          >
            <Plus size={14} /> Department
          </Button>
        }
      />

      <Diagnostics result={diagnostics} />

      {/* ---- departments ----------------------------------------------------- */}

      <Panel
        title="Departments"
        subtitle="A production department absorbs overhead into products. A service department does not: its cost is passed on."
        flush
        collapsible
        persistKey="oh-departments"
        summary={`${production.length} production · ${services.length} service`}
      >
        <div className="scroll-x">
          <table className="dtable">
            <thead>
              <tr>
                <th>Department</th>
                <th style={{ width: 160 }}>Kind</th>
                <th style={{ width: 150 }}>Absorbs on</th>
                <th className="num" style={{ width: 120 }}>
                  Labour hrs
                </th>
                <th className="num" style={{ width: 120 }}>
                  Machine hrs
                </th>
                {basesInUse.map((b) => (
                  <th key={b} className="num" style={{ width: 130 }}>
                    {KNOWN_BASES.find((k) => k.value === b)?.label ?? b}
                  </th>
                ))}
                <th style={{ width: 44 }} />
              </tr>
            </thead>
            <tbody>
              {departments.map((d) => (
                <tr key={d.id}>
                  <td>
                    <TextInput
                      value={d.name}
                      ariaLabel="Department name"
                      onCommit={(name) => editDept(d.id, (x) => ({ ...x, name }))}
                    />
                  </td>
                  <td>
                    <Select
                      value={d.kind}
                      options={[
                        { value: 'production', label: 'Production' },
                        { value: 'service', label: 'Service' },
                      ]}
                      ariaLabel="Department kind"
                      onChange={(kind) => editDept(d.id, (x) => ({ ...x, kind }))}
                    />
                  </td>
                  <td>
                    {d.kind === 'production' ? (
                      <Select
                        value={d.absorbOn ?? 'labour-hour'}
                        options={[
                          { value: 'labour-hour', label: 'Labour hour' },
                          { value: 'machine-hour', label: 'Machine hour' },
                        ]}
                        ariaLabel="Absorption basis"
                        onChange={(absorbOn) => editDept(d.id, (x) => ({ ...x, absorbOn }))}
                      />
                    ) : (
                      <span className="cell-dim">does not absorb</span>
                    )}
                  </td>
                  <td className="num">
                    <NumberInput
                      value={d.labourHours ?? 0}
                      min={0}
                      ariaLabel="Budgeted labour hours"
                      onCommit={(labourHours) => editDept(d.id, (x) => ({ ...x, labourHours }))}
                    />
                  </td>
                  <td className="num">
                    <NumberInput
                      value={d.machineHours ?? 0}
                      min={0}
                      ariaLabel="Budgeted machine hours"
                      onCommit={(machineHours) => editDept(d.id, (x) => ({ ...x, machineHours }))}
                    />
                  </td>
                  {basesInUse.map((b) => (
                    <td key={b} className="num">
                      <NumberInput
                        value={d.bases[b] ?? 0}
                        min={0}
                        ariaLabel={`${d.name} ${b}`}
                        onCommit={(v) => editDept(d.id, (x) => ({ ...x, bases: { ...x.bases, [b]: v } }))}
                      />
                    </td>
                  ))}
                  <td>
                    <Button
                      size="sm"
                      variant="quiet"
                      title="Remove department"
                      onClick={() =>
                        update((f) => ({ ...f, departments: f.departments.filter((x) => x.id !== d.id) }))
                      }
                    >
                      <Trash2 size={13} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="oh-add-basis">
          <span className="label">Add an apportionment base:</span>
          {KNOWN_BASES.filter((b) => !basesInUse.includes(b.value)).map((b) => (
            <Button
              key={b.value}
              size="sm"
              onClick={() =>
                update((f) => ({
                  ...f,
                  departments: f.departments.map((d) => ({ ...d, bases: { ...d.bases, [b.value]: d.bases[b.value] ?? 0 } })),
                }))
              }
            >
              <Plus size={12} /> {b.label}
            </Button>
          ))}
        </div>
      </Panel>

      {/* ---- step 1 and 2 ------------------------------------------------------ */}

      <Panel
        title="Allocation and apportionment"
        step="1–2"
        subtitle="Each cost reaches the departments either in full, or split on a base. The Remarks column names which."
        flush
        className="mt"
        collapsible
        persistKey="oh-step12"
        summary={`${factory.overheads.length} overheads`}
        actions={
          <Button
            size="sm"
            onClick={() =>
              update((f) => ({
                ...f,
                overheads: [
                  ...f.overheads,
                  {
                    id: `OH-${f.overheads.length + 1}`,
                    name: 'New overhead',
                    amount: 0,
                    distribution: { kind: 'allocate', departmentId: f.departments[0]?.id ?? '' },
                  },
                ],
              }))
            }
          >
            <Plus size={13} /> Overhead
          </Button>
        }
      >
        {oh.error ? (
          <div className="pad"><ErrorNote>{oh.error}</ErrorNote></div>
        ) : (
          <div className="scroll-x">
            <table className="dtable">
              <thead>
                <tr>
                  <th>Particulars</th>
                  <th className="num" style={{ width: 130 }}>
                    Total
                  </th>
                  {departments.map((d) => (
                    <th key={d.id} className="num" style={{ width: 140 }}>
                      {d.name}
                    </th>
                  ))}
                  <th style={{ width: 300 }}>Basis</th>
                  <th style={{ width: 44 }} />
                </tr>
              </thead>
              <tbody>
                {factory.overheads.map((item) => {
                  const line = oh.value?.primary.lines.find((l) => l.item.id === item.id);
                  return (
                    <tr key={item.id}>
                      <td>
                        <TextInput
                          value={item.name}
                          ariaLabel="Overhead name"
                          onCommit={(name) => editItem(item.id, (x) => ({ ...x, name }))}
                        />
                      </td>
                      <td className="num">
                        <NumberInput
                          value={item.amount}
                          suffix="&#8377;"
                          ariaLabel="Amount"
                          onCommit={(amount) => editItem(item.id, (x) => ({ ...x, amount }))}
                        />
                      </td>
                      {departments.map((d) => {
                        const share = line?.byDepartment.get(d.id);
                        return (
                          <td key={d.id} className="num">
                            {share ? <Figure of={share} size="sm" /> : <span className="cell-dim">&mdash;</span>}
                          </td>
                        );
                      })}
                      <td>
                        <div className="oh-basis">
                          <Select
                            value={item.distribution.kind}
                            options={[
                              { value: 'allocate', label: 'Allocate' },
                              { value: 'apportion', label: 'Apportion' },
                              { value: 'equally', label: 'Equally' },
                            ]}
                            ariaLabel="Distribution kind"
                            width={110}
                            onChange={(kind) =>
                              editItem(item.id, (x) => ({
                                ...x,
                                distribution:
                                  kind === 'allocate'
                                    ? { kind, departmentId: factory.departments[0]?.id ?? '' }
                                    : kind === 'apportion'
                                      ? { kind, basis: basesInUse[0] ?? 'floorArea' }
                                      : { kind: 'equally' },
                              }))
                            }
                          />
                          {item.distribution.kind === 'allocate' ? (
                            <Select
                              value={item.distribution.departmentId}
                              options={departments.map((d) => ({ value: d.id, label: d.name }))}
                              ariaLabel="Allocate to"
                              onChange={(departmentId) =>
                                editItem(item.id, (x) => ({ ...x, distribution: { kind: 'allocate', departmentId } }))
                              }
                            />
                          ) : item.distribution.kind === 'apportion' ? (
                            <Select
                              value={item.distribution.basis}
                              options={basesInUse.map((b) => ({
                                value: b,
                                label: KNOWN_BASES.find((k) => k.value === b)?.label ?? b,
                              }))}
                              ariaLabel="Apportion on"
                              onChange={(basis) =>
                                editItem(item.id, (x) => ({ ...x, distribution: { kind: 'apportion', basis } }))
                              }
                            />
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <Button
                          size="sm"
                          variant="quiet"
                          title="Remove overhead"
                          onClick={() =>
                            update((f) => ({ ...f, overheads: f.overheads.filter((x) => x.id !== item.id) }))
                          }
                        >
                          <Trash2 size={13} />
                        </Button>
                      </td>
                    </tr>
                  );
                })}

                {oh.value ? (
                  <tr className="subtotal">
                    <td>Total primary overheads &mdash; 1st step</td>
                    <td className="num">
                      <Figure of={oh.value.primary.grandTotal} />
                    </td>
                    {departments.map((d) => {
                      const t = oh.value?.primary.totals.get(d.id);
                      return (
                        <td key={d.id} className="num">
                          {t ? <Figure of={t} /> : '—'}
                        </td>
                      );
                    })}
                    <td colSpan={2} />
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* ---- step 3 ------------------------------------------------------------- */}

      <Panel
        title="Re-apportionment of service departments"
        step="3"
        collapsible
        persistKey="oh-step3"
        summary={services.length === 0 ? "none" : `${services.length} service departments`}
        subtitle={
          services.length === 0
            ? 'This factory has no service departments, so nothing is re-apportioned.'
            : 'Each service department sends its cost on in these shares. The shares need not be percentages: any positive numbers are normalised.'
        }
        flush
        className="mt"
      >
        {services.length === 0 ? (
          <Empty>No service departments.</Empty>
        ) : (
          <>
            <div className="scroll-x">
              <table className="dtable">
                <thead>
                  <tr>
                    <th>Service department</th>
                    <th className="num" style={{ width: 150 }}>
                      Cost distributed
                    </th>
                    {departments.map((d) => (
                      <th key={d.id} className="num" style={{ width: 130 }}>
                        {d.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {services.map((svc) => {
                    const spec = factory.serviceApportionments.find((s) => s.serviceDepartmentId === svc.id);
                    const passed = oh.value?.reapportionment.servicePassedOn.get(svc.id);
                    return (
                      <tr key={svc.id}>
                        <td>{svc.name}</td>
                        <td className="num">{passed ? <Figure of={passed} tone="cost" /> : '—'}</td>
                        {departments.map((d) => (
                          <td key={d.id} className="num">
                            {d.id === svc.id ? (
                              <span className="cell-dim">&mdash;</span>
                            ) : (
                              <NumberInput
                                value={spec?.shares[d.id] ?? 0}
                                min={0}
                                ariaLabel={`${svc.name} share to ${d.name}`}
                                onCommit={(v) =>
                                  update((f) => {
                                    const others = f.serviceApportionments.filter(
                                      (s) => s.serviceDepartmentId !== svc.id,
                                    );
                                    const current = f.serviceApportionments.find(
                                      (s) => s.serviceDepartmentId === svc.id,
                                    );
                                    const shares = { ...(current?.shares ?? {}), [d.id]: v };
                                    if (v === 0) delete shares[d.id];
                                    return {
                                      ...f,
                                      serviceApportionments: [
                                        ...others,
                                        { serviceDepartmentId: svc.id, shares },
                                      ],
                                    };
                                  })
                                }
                              />
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {oh.value ? (
              <div className={`oh-solver ${oh.value.reapportionment.isReciprocal ? 'oh-solver-hot' : ''}`}>
                <p className="oh-solver-head">
                  {oh.value.reapportionment.isReciprocal ? (
                    <>
                      <Pill tone="cost">simultaneous equations</Pill> These service departments serve each
                      other, so no fixed ratio exists. Each one&rsquo;s total depends on the other&rsquo;s.
                    </>
                  ) : (
                    <>
                      <Pill>ratio method</Pill> No service department serves another, so each distributes
                      exactly its own primary cost.
                    </>
                  )}
                </p>
                <pre className="oh-working mono">{oh.value.reapportionment.workings.join('\n')}</pre>
              </div>
            ) : null}
          </>
        )}
      </Panel>

      {/* ---- steps 4 and 5 ------------------------------------------------------- */}

      <Panel
        title="Absorption rate, and the rate the routing uses"
        step="4–5"
        subtitle="Overhead landing in a production department, divided by the hours it works. This is the figure the product master is not allowed to type in."
        flush
        className="mt"
      >
        {production.length === 0 ? (
          <Empty>No production departments, so nothing absorbs overhead.</Empty>
        ) : (
          <div className="scroll-x">
            <table className="dtable">
              <thead>
                <tr>
                  <th>Department</th>
                  <th className="num">Overhead after re-apportionment</th>
                  <th className="num">Hours</th>
                  <th>Basis</th>
                  <th className="num">Absorption rate</th>
                </tr>
              </thead>
              <tbody>
                {production.map((d) => {
                  const rate = oh.value?.rates.get(d.id);
                  return (
                    <tr key={d.id}>
                      <td>{d.name}</td>
                      <td className="num">{rate ? <Figure of={rate.overhead} /> : '—'}</td>
                      <td className="num">{rate ? <Figure of={rate.activity} /> : '—'}</td>
                      <td>
                        <Pill tone="info">
                          {rate?.basis === 'machine-hour' ? 'per machine hour' : 'per labour hour'}
                        </Pill>
                      </td>
                      <td className="num">
                        {rate ? <Figure of={rate.rate} size="lg" tone="cost" /> : '—'}
                      </td>
                    </tr>
                  );
                })}
                {oh.value ? (
                  <tr className="grand">
                    <td>Absorbed equals incurred</td>
                    <td className="num">
                      {formatINR(
                        production.reduce(
                          (a, d) => a + (oh.value?.reapportionment.totals.get(d.id)?.value ?? 0),
                          0,
                        ),
                      )}
                    </td>
                    <td colSpan={2} className="oh-note">
                      every rupee incurred reaches a production department
                    </td>
                    <td className="num">{formatINR(oh.value.primary.grandTotal.value)}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
