/**
 * Routes.
 *
 * `/` is the landing page -- the story, told once, for someone who has never
 * seen a cost sheet. `/app` is the console, where the work happens. They share
 * tokens and type but not layout.
 */

import type { ReactElement } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './console/Shell';
import { CostFlow } from './console/CostFlow';
import { ProductMaster } from './console/ProductMaster';
import { Overheads } from './console/Overheads';
import { CostSheet } from './console/CostSheet';
import { BreakEven } from './console/BreakEven';
import { Variances } from './console/Variances';
import { Scenarios } from './console/Scenarios';
import { Foreman } from './console/Foreman';
import { Proof } from './console/Proof';
import { Syllabus } from './console/Syllabus';
import { Landing } from './landing/Landing';
import './console/screens.css';

export function App(): ReactElement {
  return (
    // Hash routing: the Electron build and a file:// demo have no server to
    // rewrite paths, and the cabin demo must survive being opened from disk.
    <HashRouter>
      <div className="grain" aria-hidden="true" />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app" element={<Shell />}>
          <Route index element={<CostFlow />} />
          <Route path="product" element={<ProductMaster />} />
          <Route path="overheads" element={<Overheads />} />
          <Route path="cost-sheet" element={<CostSheet />} />
          <Route path="break-even" element={<BreakEven />} />
          <Route path="variances" element={<Variances />} />
          <Route path="scenarios" element={<Scenarios />} />
          <Route path="foreman" element={<Foreman />} />
          <Route path="syllabus" element={<Syllabus />} />
          <Route path="proof" element={<Proof />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
