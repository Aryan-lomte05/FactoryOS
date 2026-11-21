/**
 * Routes.
 *
 * `/` is the landing page -- the story, told once, for someone who has never
 * seen a cost sheet. `/app` is the console, where the work happens. They share
 * tokens and type but not layout, the same split Synapse uses.
 */

import type { ReactElement } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './console/Shell';
import { Proof } from './console/Proof';
import { Placeholder } from './console/Placeholder';

export function App(): ReactElement {
  return (
    // Hash routing: the Electron build and a file:// demo have no server to
    // rewrite paths, and the cabin demo must survive being opened from disk.
    <HashRouter>
      <div className="grain" aria-hidden="true" />
      <Routes>
        <Route path="/" element={<Navigate to="/app/proof" replace />} />
        <Route path="/app" element={<Shell />}>
          <Route index element={<Placeholder title="Cost flow" ordinal="01" />} />
          <Route path="product" element={<Placeholder title="Product master" ordinal="02" />} />
          <Route path="overheads" element={<Placeholder title="Overheads" ordinal="03" />} />
          <Route path="cost-sheet" element={<Placeholder title="Cost sheet" ordinal="04" />} />
          <Route path="break-even" element={<Placeholder title="Break-even" ordinal="05" />} />
          <Route path="variances" element={<Placeholder title="Variances" ordinal="06" />} />
          <Route path="scenarios" element={<Placeholder title="Scenarios" ordinal="07" />} />
          <Route path="foreman" element={<Placeholder title="Foreman" ordinal="08" />} />
          <Route path="proof" element={<Proof />} />
        </Route>
        <Route path="*" element={<Navigate to="/app/proof" replace />} />
      </Routes>
    </HashRouter>
  );
}
