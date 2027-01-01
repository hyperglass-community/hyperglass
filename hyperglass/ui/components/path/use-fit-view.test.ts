import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFitView } from './use-fit-view';

import type { ReactFlowState } from 'reactflow';

// React Flow's store, reduced to what the hook reads: the nodes' measured sizes.
const flow = vi.hoisted(() => ({
  sizes: [] as Array<{ width?: number | null; height?: number | null }>,
  fitView: vi.fn(() => true),
}));

vi.mock('reactflow', () => ({
  useReactFlow: () => ({ fitView: flow.fitView }),
  useStore: (selector: (state: ReactFlowState) => unknown) =>
    selector({
      nodeInternals: new Map(flow.sizes.map((size, index) => [String(index), size])),
    } as unknown as ReactFlowState),
}));

const MEASURED = [{ width: 128, height: 64 }];
const NOT_MEASURED = [{ width: null, height: null }];

function setup(moved = { current: false }) {
  const hook = renderHook(({ layout }) => useFitView(layout, moved), {
    initialProps: { layout: 'a:0:0:128' },
  });
  return { moved, ...hook };
}

beforeEach(() => {
  flow.sizes = MEASURED;
  flow.fitView.mockReset();
  flow.fitView.mockReturnValue(true);
});

// #869: the layout widens when AS names arrive after the graph opened.
describe('useFitView', () => {
  it('leaves the first fit to onInit', () => {
    setup();
    expect(flow.fitView).not.toHaveBeenCalled();
  });

  it('fits the view again when the layout changes', () => {
    const { rerender } = setup();
    rerender({ layout: 'a:0:0:240' });
    expect(flow.fitView).toHaveBeenCalledTimes(1);
    // The same layout again needs no fit.
    rerender({ layout: 'a:0:0:240' });
    expect(flow.fitView).toHaveBeenCalledTimes(1);
  });

  it('waits until the nodes of the new layout are measured', () => {
    const { rerender } = setup();
    flow.sizes = NOT_MEASURED;
    rerender({ layout: 'a:0:0:240' });
    expect(flow.fitView).not.toHaveBeenCalled();

    flow.sizes = MEASURED;
    rerender({ layout: 'a:0:0:240' });
    expect(flow.fitView).toHaveBeenCalledTimes(1);
  });

  it('tries again after a fit that did nothing', () => {
    const { rerender } = setup();
    flow.fitView.mockReturnValueOnce(false);
    rerender({ layout: 'a:0:0:240' });
    expect(flow.fitView).toHaveBeenCalledTimes(1);

    flow.sizes = [{ width: 240, height: 64 }];
    rerender({ layout: 'a:0:0:240' });
    expect(flow.fitView).toHaveBeenCalledTimes(2);
  });

  it('leaves the view alone once the user has panned or zoomed', () => {
    const { rerender, moved } = setup();
    moved.current = true;
    rerender({ layout: 'a:0:0:240' });
    expect(flow.fitView).not.toHaveBeenCalled();

    // After the user fits the nodes, the view follows the next layout again.
    moved.current = false;
    rerender({ layout: 'a:0:0:300' });
    expect(flow.fitView).toHaveBeenCalledTimes(1);
  });
});
