/**
 * Below the `md` breakpoint the route table shows each route as a card. CSS picks the
 * layout, so both views are in the DOM here: the table, and the cards under
 * `data-testid="route-cards"`. jsdom treats the cards as hidden, so role queries on them
 * pass `hidden: true`. It cannot apply breakpoints, so the breakpoint test reads the
 * generated CSS rules instead.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { makeConfig, renderWithProviders, testConfig } from '~/__tests__/render';
import { BGPTable } from './bgp-table';

import type { Config } from '~/types';

const best: Route = {
  prefix: '192.0.2.0/24',
  active: true,
  age: 3600,
  weight: 200,
  med: 0,
  local_preference: 165,
  as_path: [64496, 64497, 64498],
  as_set_origin: false,
  communities: ['64496:100', '64496:200,Learned from a peer', '64496:100'],
  ext_communities: [],
  next_hop: '198.51.100.1',
  source_as: 64498,
  source_rid: '203.0.113.1',
  peer_rid: '203.0.113.2',
  rpki_state: 1,
  filtered: false,
  next_hop_asn: 'AS64499',
  next_hop_org: 'Example Transit',
  next_hop_country: null,
};

const backup: Route = {
  ...best,
  active: false,
  local_preference: 160,
  as_path: [64500, 64501, 64498],
  communities: [],
  next_hop: '198.51.100.2',
  next_hop_asn: null,
  next_hop_org: null,
  rpki_state: 2,
};

const other: Route = { ...best, prefix: '2001:db8::/32', next_hop: '2001:db8::1' };

function output(routes: Route[]): StructuredResponse {
  return {
    vrf: 'default',
    count: routes.length,
    routes,
    winning_weight: 'high',
    asn_organizations: {},
  } as unknown as StructuredResponse;
}

function renderRoutes(routes: Route[], config: Config = testConfig) {
  const result = renderWithProviders(<BGPTable>{output(routes)}</BGPTable>, { config });
  const cards = within(screen.getByTestId('route-cards'));
  return { ...result, cards };
}

/** The `display` values the generated CSS gives `el`, by media condition ('' for none). */
function displayRules(el: Element): Record<string, string> {
  const result = {} as Record<string, string>;
  const classes = Array.from(el.classList);
  const visit = (rules: CSSRuleList, media: string): void => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSMediaRule) {
        visit(rule.cssRules, rule.conditionText);
      } else if ('cssRules' in rule && !(rule instanceof CSSStyleRule)) {
        visit((rule as CSSGroupingRule).cssRules, media);
      } else if (rule instanceof CSSStyleRule) {
        const own = classes.some(c => rule.selectorText === `.${c}`);
        if (own && rule.style.display) {
          result[media] = rule.style.display;
        }
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    visit(sheet.cssRules, '');
  }
  return result;
}

/** The next hops shown in `el`, in order. */
function nextHops(el: HTMLElement): string[] {
  return within(el)
    .getAllByText(/^198\.51\.100\.\d+$/)
    .map(node => node.textContent as string);
}

/** Opens every card, to show the rest of each route below its path. */
function expandAll(): void {
  for (const toggle of screen.getAllByTestId('route-card-toggle')) {
    fireEvent.click(toggle);
  }
}

const text = testConfig.web.text;
const communitiesButton = new RegExp(`^${text.routeCommunities} \\(`);
const md = 'screen and (min-width: 48rem)';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('route cards', () => {
  it('shows the prefix, the best badge, the RPKI state, the AS path and the next hop', () => {
    const { cards } = renderRoutes([best, backup]);
    // The prefix on each card, and no separate heading.
    expect(cards.getAllByText('192.0.2.0/24')).toHaveLength(2);
    expect(cards.queryAllByRole('heading', { hidden: true })).toHaveLength(0);
    // Only the active route has the badge, and its card the green edge.
    expect(cards.getAllByText(text.routeBest)).toHaveLength(1);
    expect(screen.getByTestId('route-cards').querySelectorAll('[data-best]')).toHaveLength(1);
    expect(cards.getByText(text.rpkiValid)).toBeInTheDocument();
    expect(cards.getByText(text.rpkiUnknown)).toBeInTheDocument();
    for (const asn of ['64496', '64497', '64500', '64501']) {
      expect(cards.getByRole('link', { name: asn, hidden: true })).toHaveAttribute(
        'href',
        expect.stringContaining(asn),
      );
    }
    expect(cards.getAllByRole('link', { name: '64498', hidden: true })).toHaveLength(2);
    expandAll();
    expect(cards.getByText('198.51.100.1')).toBeInTheDocument();
    expect(cards.getByText(/64499 - Example Transit/)).toBeInTheDocument();
  });

  it('starts compact: the header and the path, with the rest of the route hidden', () => {
    const { cards } = renderRoutes([best]);
    const toggle = screen.getByTestId('route-card-toggle');
    const detail = screen.getByTestId('route-card-detail');
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', detail.id);
    expect(detail).toHaveAttribute('hidden');
    // The header and the path sit outside the hidden region.
    expect(toggle).toHaveTextContent('192.0.2.0/24');
    expect(toggle).toHaveTextContent(text.routeBest);
    expect(toggle).toHaveTextContent(text.rpkiValid);
    const link = cards.getByRole('link', { name: '64496', hidden: true });
    expect(detail).not.toContainElement(link);
    // The next hop, attributes and communities sit inside it.
    expect(detail).toContainElement(cards.getByText('198.51.100.1'));
    expect(detail.querySelector('dl')).not.toBeNull();
    expect(detail).toContainElement(
      cards.getByRole('button', { name: communitiesButton, hidden: true }),
    );
  });

  it('opens and closes one card from its header', () => {
    renderRoutes([best, backup]);
    const [first, second] = screen.getAllByTestId('route-card-toggle');
    const [firstDetail, secondDetail] = screen.getAllByTestId('route-card-detail');
    fireEvent.click(first);
    expect(first).toHaveAttribute('aria-expanded', 'true');
    expect(firstDetail).not.toHaveAttribute('hidden');
    expect(within(firstDetail).getByText('198.51.100.1')).toBeInTheDocument();
    expect(within(firstDetail).getByText(text.routeLocalPreference)).toBeInTheDocument();
    expect(
      within(firstDetail).getByRole('button', { name: communitiesButton, hidden: true }),
    ).toHaveAttribute('aria-expanded', 'false');
    // The other card stays compact.
    expect(second).toHaveAttribute('aria-expanded', 'false');
    expect(secondDetail).toHaveAttribute('hidden');

    fireEvent.click(first);
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(firstDetail).toHaveAttribute('hidden');
  });

  it('opens a path link without toggling the card', () => {
    const { cards } = renderRoutes([best]);
    const toggle = screen.getByTestId('route-card-toggle');
    const link = cards.getByRole('link', { name: '64497', hidden: true });
    expect(toggle).not.toContainElement(link);
    fireEvent.click(link);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('names each card toggle with its route, at least 44 px tall', () => {
    renderRoutes([best, { ...best, active: false, next_hop: '198.51.100.9' }]);
    const toggles = screen.getAllByTestId('route-card-toggle');
    expect(toggles[0]).toHaveTextContent(/, 198\.51\.100\.1$/);
    expect(toggles[1]).toHaveTextContent(/, 198\.51\.100\.9$/);
    expect(getComputedStyle(toggles[0]).minHeight).toBe('44px');
  });

  it('names the RPKI state and the AS path for a screen reader, from the column headers', () => {
    const { cards } = renderRoutes([best]);
    expect(cards.getByText(`${text.routeRpkiState}:`)).toBeInTheDocument();
    expect(cards.getByText(`${text.routeAsPath}:`)).toBeInTheDocument();
  });

  it('shows the visible attributes with their configured labels', () => {
    renderRoutes([best]);
    expandAll();
    const card = within(screen.getByTestId('route-cards').querySelector('dl') as HTMLElement);
    for (const [label, value] of [
      [text.routeLocalPreference, '165'],
      [text.routeMed, '0'],
      [text.routeWeight, '200'],
      [text.routeOriginator, '203.0.113.1'],
      [text.routePeer, '203.0.113.2'],
    ]) {
      const term = card.getByText(label);
      expect(term.tagName).toBe('DT');
      expect(term.nextElementSibling).toHaveTextContent(value);
    }
    expect(card.getByText(text.routeAge)).toBeInTheDocument();
  });

  it('keeps addresses whole: a row of their own, no break in IPv4, breaks after colons in IPv6', () => {
    const { cards } = renderRoutes([{ ...best, peer_rid: '2001:db8:1:2::1' }]);
    expandAll();
    const originator = cards.getByText(text.routeOriginator).parentElement as HTMLElement;
    expect(getComputedStyle(originator).gridColumn).toBe('1 / -1');
    const peer = cards.getByText(text.routePeer).nextElementSibling as HTMLElement;
    expect(peer).toHaveTextContent('2001:db8:1:2::1');
    expect(peer.querySelectorAll('wbr')).toHaveLength(5);
    expect(originator.querySelectorAll('wbr')).toHaveLength(0);
    expect(getComputedStyle(cards.getByText('198.51.100.1')).whiteSpace).toBe('nowrap');
  });

  it('opens and closes the communities, with each name under its code', () => {
    const { cards } = renderRoutes([best]);
    expandAll();
    // The route repeats a community, which is counted and listed once. The name ends
    // with the route, so each card's toggle is distinct.
    const toggle = cards.getByRole('button', {
      name: new RegExp(
        `^${text.routeCommunities} \\(2\\)\\s*, 192\\.0\\.2\\.0/24 198\\.51\\.100\\.1$`,
      ),
      hidden: true,
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const list = document.getElementById(toggle.getAttribute('aria-controls') as string);
    expect(list).toHaveAttribute('hidden');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(list).not.toHaveAttribute('hidden');
    expect(within(list as HTMLElement).getByText('64496:100')).toBeInTheDocument();
    expect(within(list as HTMLElement).getByText('64496:200')).toBeInTheDocument();
    expect(within(list as HTMLElement).getByText('Learned from a peer')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(list).toHaveAttribute('hidden');
  });

  it('gives two routes to one prefix distinct communities toggles', () => {
    const { cards } = renderRoutes([best, { ...best, active: false, next_hop: '198.51.100.9' }]);
    expandAll();
    const names = cards
      .getAllByRole('button', { name: communitiesButton, hidden: true })
      .map(button => button.textContent);
    expect(names).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
  });

  it('lists extended communities under a toggle of their own once there are some', () => {
    const { cards } = renderRoutes([{ ...best, ext_communities: ['target:64496:1'] }]);
    expandAll();
    const toggle = cards.getByRole('button', {
      name: new RegExp(`^${text.routeExtCommunities} \\(1\\)`),
      hidden: true,
    });
    fireEvent.click(toggle);
    expect(cards.getByText('target:64496:1')).toBeInTheDocument();
    // The grid leaves them out.
    const terms = cards.getAllByText(new RegExp(text.routeExtCommunities));
    expect(terms.filter(el => el.tagName === 'DT')).toHaveLength(0);
  });

  it('shows a route with no communities, no next hop org and no age', () => {
    const { cards } = renderRoutes([{ ...backup, age: -1 }]);
    expandAll();
    expect(cards.getByText(text.noCommunities)).toBeInTheDocument();
    // No extended communities and no age: a blank value in the attribute grid.
    for (const label of [text.routeExtCommunities, text.routeAge]) {
      const term = cards.getByText(label);
      expect(term.tagName).toBe('DT');
      expect(term.nextElementSibling).toHaveTextContent(text.noValue);
    }
    expect(
      cards.queryByRole('button', { name: communitiesButton, hidden: true }),
    ).not.toBeInTheDocument();
    expect(cards.getByText('198.51.100.2').parentElement).toHaveTextContent(
      `${text.routeNextHop} 198.51.100.2`,
    );
    expect(cards.getByText('198.51.100.2').parentElement).not.toHaveTextContent('·');
    expect(cards.queryByText(text.routeBest)).not.toBeInTheDocument();
  });

  it('hides a field the table hides', () => {
    const config = makeConfig({
      parsedDataFields: [
        ['Prefix', 'prefix', 'left'],
        ['Active', 'active', null],
        ['AS Path', 'as_path', 'left'],
        ['Weight', 'weight', null],
        ['Local Pref', 'local_preference', 'center'],
        ['Communities', 'communities', null],
      ],
    }) as Config;
    const { cards } = renderRoutes([best], config);
    expandAll();
    expect(cards.getByText('Local Pref')).toBeInTheDocument();
    expect(cards.queryByText('Weight')).not.toBeInTheDocument();
    expect(cards.queryByText('200')).not.toBeInTheDocument();
    expect(cards.queryByText(new RegExp(text.routeNextHop))).not.toBeInTheDocument();
    expect(cards.queryByText('198.51.100.1')).not.toBeInTheDocument();
    expect(cards.queryByText(text.rpkiValid)).not.toBeInTheDocument();
    // Only the card's own toggle: no communities toggle.
    expect(cards.getAllByRole('button', { hidden: true })).toEqual([
      screen.getByTestId('route-card-toggle'),
    ]);
    // The hidden active column still marks the best route.
    expect(cards.getByText(text.routeBest)).toBeInTheDocument();
  });

  it('keeps the table order and sets each run of routes for one prefix apart', () => {
    renderRoutes([best, other, backup]);
    const groups = Array.from(
      screen.getByTestId('route-cards').querySelectorAll('[data-prefix]'),
      group => group.getAttribute('data-prefix'),
    );
    expect(groups).toEqual(['192.0.2.0/24', '2001:db8::/32', '192.0.2.0/24']);
  });

  it('shows the table at md and up and in print, and the cards only on a smaller screen', () => {
    renderRoutes([best, backup]);
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(displayRules(table)).toEqual({ '': 'none', [md]: 'block', print: 'block' });
    const cards = screen.getByTestId('table-cards');
    expect(displayRules(cards)).toEqual({ [md]: 'none', print: 'none' });
  });

  it('follows the table sort and paging, with no sort control of its own', () => {
    const routes = Array.from({ length: 60 }, (_, i) => ({
      ...best,
      active: i === 0,
      next_hop: `198.51.100.${i + 1}`,
      // 37 and 100 share no factor, so the 60 values differ and the order is exact.
      local_preference: (i * 37) % 100,
    }));
    // Few columns, so two views of 50 rows render quickly.
    const config = makeConfig({
      parsedDataFields: [
        ['Active', 'active', null],
        ['Next Hop', 'next_hop', 'left'],
        [text.routeLocalPreference, 'local_preference', 'center'],
      ],
    }) as Config;
    renderRoutes(routes, config);
    const table = screen.getByRole('table');
    const cards = screen.getByTestId('route-cards');
    expect(
      within(screen.getByTestId('table-cards')).queryByRole('combobox', { hidden: true }),
    ).toBeNull();
    expect(nextHops(cards)).toEqual(routes.slice(0, 50).map(route => route.next_hop));

    fireEvent.click(within(table).getByText(text.routeLocalPreference));
    const expected = [...routes]
      .sort((a, b) => a.local_preference - b.local_preference)
      .map(route => route.next_hop);
    expect(nextHops(table)).toEqual(expected.slice(0, 50));
    expect(nextHops(cards)).toEqual(nextHops(table));

    fireEvent.click(screen.getByRole('button', { name: text.nextPage }));
    expect(nextHops(table)).toEqual(expected.slice(50));
    expect(nextHops(cards)).toEqual(nextHops(table));
  });
});

describe('a communities menu in the table, when the table gives way to the cards', () => {
  it("closes, and focus moves to the first card's toggle", async () => {
    const listeners = new Map<(event: { media: string; matches: boolean }) => void, string>();
    let wide = true;
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        get matches() {
          return query.includes('min-width') ? wide : false;
        },
        media: query,
        addEventListener: (
          _: string,
          listener: (event: { media: string; matches: boolean }) => void,
        ) => listeners.set(listener, query),
        removeEventListener: (
          _: string,
          listener: (event: { media: string; matches: boolean }) => void,
        ) => listeners.delete(listener),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    );
    renderRoutes([best]);
    const table = screen.getByRole('table');
    const trigger = within(table).getByRole('button', { expanded: false });
    fireEvent.click(trigger);
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'));
    trigger.focus();

    // What the md rules do as the viewport narrows, which jsdom cannot apply itself.
    wide = false;
    screen.getByTestId('table-cards').style.display = 'block';
    act(() => {
      for (const [listener, query] of listeners) {
        listener({ media: query, matches: query.includes('min-width') ? wide : false });
      }
    });
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
    await waitFor(() => expect(screen.getByTestId('route-card-toggle')).toHaveFocus());
  });
});
