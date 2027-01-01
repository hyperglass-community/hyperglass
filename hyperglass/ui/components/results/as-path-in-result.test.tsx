import { Accordion } from '@chakra-ui/react';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IMPORT_WAIT, makeConfig, renderWithProviders } from '~/__tests__/render';
import { useFormState } from '~/hooks';
import { Result } from './individual';

// #897: the AS path dialog of a live `Result` follows the response stored for its location.
// The graph needs a layout engine that jsdom lacks, so a stand-in shows what it is given.
vi.mock('../path/chart', () => ({
  Chart: ({ data }: { data?: StructuredResponse }) => (
    <div data-testid="chart">
      {data === undefined
        ? 'no data'
        : data.routes
            .flatMap(route => route.as_path)
            .map(asn => data.asn_organizations?.[String(asn)]?.name ?? `AS${asn}`)
            .join(', ')}
    </div>
  ),
}));

const initialFormState = useFormState.getState();

const form = {
  queryLocation: ['router_one'],
  queryTarget: ['192.0.2.0/24'],
  queryType: '__hyperglass_juniper_bgp_route__',
  queryVariables: {},
};

const route = {
  prefix: '192.0.2.0/24',
  active: true,
  age: 3600,
  weight: 170,
  med: 0,
  local_preference: 100,
  as_path: [64496, 64497],
  as_set_origin: false,
  communities: [],
  ext_communities: [],
  next_hop: '198.51.100.1',
  source_as: 64497,
  source_rid: '198.51.100.1',
  peer_rid: '198.51.100.1',
  rpki_state: 1,
  filtered: false,
  next_hop_asn: null,
  next_hop_org: null,
  next_hop_country: null,
};

function response(): QueryResponse {
  return {
    id: 'c0ffee',
    random: 'r4nd0m',
    cached: false,
    runtime: 2,
    level: 'success',
    timestamp: '2026-11-20 08:00:00',
    keywords: [],
    output: {
      vrf: 'default',
      count: 1,
      routes: [route],
      winning_weight: 'low',
      asn_organizations: {},
    },
    format: 'application/json',
    enrichment: 'complete',
  } as unknown as QueryResponse;
}

const NAMES = {
  '64496': { name: 'Example Transit', country: 'ZA' },
  '64497': { name: 'Example Origin', country: 'ZA' },
};

/**
 * A `fetch` stub: `/api/query` answers with the response, and `/api/aspath/enrich` answers
 * with the names when the returned function is called.
 */
function stubFetch(): { lookups(): number; answerLookup(): void } {
  let resolve: (value: Response) => void = () => undefined;
  let lookups = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/aspath/enrich') {
        lookups += 1;
        return new Promise<Response>(r => {
          resolve = r;
        });
      }
      return { ok: true, json: async () => response(), statusText: 'OK' } as Response;
    }),
  );
  return {
    lookups: () => lookups,
    answerLookup: () =>
      resolve({
        ok: true,
        json: async () => ({ success: true, asn_organizations: NAMES }),
      } as Response),
  };
}

/** The location's accordion button. An open dialog hides it from the accessibility tree. */
function header(): HTMLElement {
  return screen.getByRole('button', { name: /Router One/, hidden: true });
}

/** Render the result, wait for its response, and open its AS path dialog. */
async function openPath(options: { enrich: boolean; open?: string[] }): Promise<HTMLElement> {
  const config = makeConfig({ web: { aspathEnrichment: options.enrich } });
  renderWithProviders(
    <Accordion.Root multiple defaultValue={options.open ?? []}>
      <Result index={0} queryLocation="router_one" />
    </Accordion.Root>,
    { config },
  );
  const button = await screen.findByRole('button', { name: 'View AS Path' }, IMPORT_WAIT);
  await waitFor(() => expect(button).toBeEnabled(), IMPORT_WAIT);
  await waitFor(() => expect(button.querySelector('svg')).toBeInTheDocument(), IMPORT_WAIT);
  await userEvent.click(button);
  return screen.findByRole('dialog');
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  vi.spyOn(console, 'debug').mockImplementation(() => undefined);
  useFormState.setState({ ...initialFormState, form, status: 'results' }, true);
});

afterEach(() => {
  cleanup();
  useFormState.setState(initialFormState, true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Result AS path dialog', () => {
  it('shows the graph of a location that stays collapsed', async () => {
    stubFetch();
    // Another location is open, so this one does not expand when its response arrives.
    const dialog = await openPath({ enrich: false, open: ['1'] });

    expect(header()).toHaveAttribute('aria-expanded', 'false');
    expect(within(dialog).getByTestId('chart')).toHaveTextContent('AS64496, AS64497');
  });

  it('shows the names in the open graph when the lookup answers', async () => {
    const fetch = stubFetch();
    const dialog = await openPath({ enrich: true });
    await waitFor(() => expect(fetch.lookups()).toBe(1));
    expect(within(dialog).getByTestId('chart')).toHaveTextContent('AS64496, AS64497');

    await act(async () => fetch.answerLookup());

    await waitFor(() =>
      expect(within(dialog).getByTestId('chart')).toHaveTextContent(
        'Example Transit, Example Origin',
      ),
    );
    expect(fetch.lookups()).toBe(1);
  });
});
