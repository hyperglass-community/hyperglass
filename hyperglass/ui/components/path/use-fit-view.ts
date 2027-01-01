import { useEffect, useRef } from 'react';
import { useReactFlow, useStore } from 'reactflow';

import type { ReactFlowState } from 'reactflow';

/** The measured sizes of the nodes, or `null` until every node has one, which a fit needs. */
const measured = (state: ReactFlowState): string | null => {
  const sizes: string[] = [];
  for (const node of state.nodeInternals.values()) {
    if (!node.width || !node.height) {
      return null;
    }
    sizes.push(`${node.width}:${node.height}`);
  }
  return sizes.join('|');
};

/**
 * Fit the view to the nodes again when their layout changes, for as long as the user has
 * not panned or zoomed. Node positions depend on the AS names, which can arrive after the
 * graph opened: without a new fit, the wider layout leaves nodes outside the view (#869).
 *
 * The first fit is `onInit`'s. Call this hook in a child of `ReactFlow`.
 *
 * @param layout A string that changes when a node's position or width does.
 * @param moved Whether the user has panned or zoomed: then the view is theirs.
 */
export function useFitView(layout: string, moved: { readonly current: boolean }): void {
  // React Flow measures the nodes of a new layout after it renders them, and a fit before
  // that does nothing: so the fit waits for their sizes.
  const sizes = useStore(measured);
  const { fitView } = useReactFlow();
  const fitted = useRef(layout);

  useEffect(() => {
    if (sizes === null || fitted.current === layout) {
      return;
    }
    // A fit that did nothing is tried again when the sizes change.
    if (moved.current || fitView()) {
      fitted.current = layout;
    }
  }, [sizes, layout, fitView, moved]);
}
