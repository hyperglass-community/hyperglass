import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '~/__tests__/render';
import { Chart } from './chart';

// Two names long enough to wrap, so each offers its full name in a tooltip.
const LONG_A = 'Example Long Distance Transit Carrier of the Northern Hemisphere';
const LONG_B = 'Another Very Long Regional Internet Exchange Member Organisation';

const data = {
  vrf: 'default',
  count: 2,
  routes: [{ as_path: [65000, 64501] }, { as_path: [65000, 64502] }],
  winning_weight: 'high',
  asn_organizations: { '64501': { name: LONG_A }, '64502': { name: LONG_B } },
} as unknown as StructuredResponse;

/** The name inside the node with this name: what a finger taps. */
function nodeName(name: string): HTMLElement {
  const found = Array.from(document.querySelectorAll<HTMLElement>('.react-flow__node p')).find(
    element => element.textContent === name,
  );
  if (found === undefined) {
    throw new Error(`No node named ${name}`);
  }
  return found;
}

const tooltip = (name: string): HTMLElement | null => screen.queryByRole('tooltip', { name });

/**
 * One tap of a finger, as a touchscreen sends it to the page: the pointer goes down, up and
 * away, and then comes the click.
 */
async function tap(element: Element): Promise<void> {
  const touch = { pointerType: 'touch', pointerId: 2, button: 0, isPrimary: true };
  await act(async () => {
    fireEvent.pointerDown(element, touch);
  });
  await act(async () => {
    fireEvent.pointerUp(element, touch);
    fireEvent.pointerOut(element, touch);
    fireEvent.pointerLeave(element, touch);
  });
  await act(async () => {
    fireEvent.click(element);
  });
}

async function renderChart(): Promise<void> {
  renderWithProviders(<Chart data={data} />);
  await waitFor(() => expect(nodeName(LONG_A)).toBeInTheDocument());
}

beforeEach(() => {
  vi.spyOn(console, 'debug').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// #869: a name that wraps is also offered in a tooltip, which a touchscreen opens by a tap.
describe('Chart name tooltip on a touchscreen', () => {
  it('opens on a tap and closes on a second tap of the same node', async () => {
    await renderChart();
    expect(tooltip(LONG_A)).toBeNull();

    await tap(nodeName(LONG_A));
    await waitFor(() => expect(tooltip(LONG_A)).toBeInTheDocument());

    await tap(nodeName(LONG_A));
    await waitFor(() => expect(tooltip(LONG_A)).toBeNull());

    await tap(nodeName(LONG_A));
    await waitFor(() => expect(tooltip(LONG_A)).toBeInTheDocument());
  });

  it('closes on a tap of the background', async () => {
    await renderChart();
    await tap(nodeName(LONG_A));
    await waitFor(() => expect(tooltip(LONG_A)).toBeInTheDocument());

    await tap(document.querySelector('.react-flow__pane') as Element);
    await waitFor(() => expect(tooltip(LONG_A)).toBeNull());
  });

  it('shows one tooltip at a time', async () => {
    await renderChart();
    await tap(nodeName(LONG_A));
    await waitFor(() => expect(tooltip(LONG_A)).toBeInTheDocument());

    await tap(nodeName(LONG_B));
    await waitFor(() => expect(tooltip(LONG_B)).toBeInTheDocument());
    await waitFor(() => expect(tooltip(LONG_A)).toBeNull());
  });
});
