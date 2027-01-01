import { createElement } from 'react';
import { expect, test } from 'vitest';
import { renderWithProviders, testConfig } from '~/__tests__/render';
import {
  NODE_MAX_WIDTH,
  NODE_MIN_WIDTH,
  buildElements,
  nodeWidth,
  useElements,
} from './use-elements';

import type { Node } from 'reactflow';
import type { NodeData } from './chart';

const text = testConfig.web.text;

const route = (as_path: number[]) =>
  ({ as_path }) as unknown as StructuredResponse['routes'][number];

test('buildElements - shares one node per ASN across paths', () => {
  const data = {
    routes: [route([65000, 174, 13335]), route([65000, 3356, 13335]), route([65000, 174, 13335])],
    asn_organizations: {},
  } as unknown as StructuredResponse;
  const elements = [...buildElements({ asn: '65000', name: 'Lab' }, data, text)];
  const nodes = elements.filter(element => 'position' in element).map(element => element.id);
  const edges = elements.filter(element => 'source' in element).map(element => element.id);

  expect(nodes.sort()).toEqual(['13335', '174', '3356', '65000']);
  expect(edges.sort()).toEqual(['e174-13335', 'e3356-13335', 'e65000-174', 'e65000-3356']);
});

test('buildElements - skips traceroute hops whose ASN is missing or a parser placeholder', () => {
  const hop = (asn: string | null, org: string | null = null) => ({ asn, org });
  const data = {
    hops: [
      hop('174'),
      hop('None'),
      hop('null'),
      hop(''),
      hop(null),
      hop('IXP', 'null'),
      hop('13335'),
    ],
    asn_organizations: {},
  } as unknown as TracerouteResult;
  const elements = [...buildElements({ asn: '65000', name: 'Lab' }, data, text)];
  const nodes = elements.filter(element => 'position' in element);

  expect(nodes.map(node => node.id).sort()).toEqual(['13335', '174', '65000', 'IXP-IXP']);
  expect(nodes.find(node => node.id === 'IXP-IXP')?.data?.name).toBe('IXP');
});

test('buildElements - labels a node by its ASN when its organisation is a placeholder', () => {
  const data = {
    routes: [route([65000, 174])],
    asn_organizations: { '174': { name: 'None' } },
  } as unknown as StructuredResponse;
  const elements = [...buildElements({ asn: '65000', name: 'Lab' }, data, text)];
  const node = elements.find(element => element.id === '174');

  expect(node && 'data' in node ? node.data?.name : undefined).toBe('AS174');
});

test('buildElements - names unknown, private and exchange-point nodes with web.text (#651)', () => {
  const labels = { asPathAsn: 'SA {asn}', asPathIxp: 'PIX', asPathPrivate: 'Privé/inconnu' };
  const bgp = {
    routes: [route([65000, 174, 0])],
    asn_organizations: {},
  } as unknown as StructuredResponse;
  const traceroute = {
    hops: [{ asn: 'IXP', org: null }],
    asn_organizations: {},
  } as unknown as TracerouteResult;
  const name = (data: AllStructuredResponses, id: string) => {
    const node = [...buildElements({ asn: '65000', name: 'Lab' }, data, labels)].find(
      element => element.id === id,
    );
    return node && 'data' in node ? node.data?.name : undefined;
  };

  expect(name(bgp, '174')).toBe('SA 174');
  expect(name(bgp, '0')).toBe('Privé/inconnu');
  expect(name(traceroute, 'IXP-PIX')).toBe('PIX');
});

test('buildElements - uses the first known ASN at each TTL before collapsing repeats', () => {
  const data = {
    hops: [
      { hop_number: 1, asn: null },
      { hop_number: 1, asn: '174' },
      { hop_number: 1, asn: '3356' },
      { hop_number: 2, asn: '174' },
      { hop_number: 2, asn: '3356' },
      { hop_number: 3, asn: '13335' },
    ],
    asn_organizations: {},
  } as unknown as TracerouteResult;
  const elements = [...buildElements({ asn: '65000', name: 'Lab' }, data, text)];
  const edges = elements.filter(element => 'source' in element).map(element => element.id);

  expect(edges.sort()).toEqual(['e174-13335', 'e65000-174']);
});

const layout = (data: AllStructuredResponses) =>
  [...buildElements({ asn: '65000', name: 'Lab' }, data, text)].filter(
    (element): element is Node<NodeData> => 'position' in element,
  );

test('buildElements - spaces long-named nodes at one depth by their width (#869)', () => {
  const data = {
    routes: [
      route([65000, 64501, 64510]),
      route([65000, 64502, 64510]),
      route([65000, 64503, 64510]),
    ],
    asn_organizations: {
      '64501': { name: 'Example Telecommunications Holdings Pty Ltd' },
      '64502': { name: 'Example Anycast Access' },
      '64503': { name: 'Example Global Backbone (Anycast)' },
      '64510': { name: 'Example Content Delivery Network' },
    },
  } as unknown as StructuredResponse;
  const nodes = layout(data);

  for (const node of nodes) {
    expect(node.data.width).toBeGreaterThanOrEqual(NODE_MIN_WIDTH);
    expect(node.data.width).toBeLessThanOrEqual(NODE_MAX_WIDTH);
  }
  const depth = nodes.filter(node => ['64501', '64502', '64503'].includes(node.id));
  expect(new Set(depth.map(node => node.position.y)).size).toBe(1);
  depth.sort((a, b) => a.position.x - b.position.x);
  for (const [idx, node] of depth.slice(1).entries()) {
    const left = depth[idx];
    expect(node.position.x).toBeGreaterThanOrEqual(left.position.x + left.data.width);
  }
  expect(depth.find(node => node.id === '64501')?.data.width).toBe(NODE_MAX_WIDTH);
  expect(depth.find(node => node.id === '64501')?.data.wraps).toBe(true);
});

test('buildElements - keeps short-named nodes at the minimum width', () => {
  const data = {
    routes: [route([65000, 174, 13335]), route([65000, 3356, 13335])],
    asn_organizations: {},
  } as unknown as StructuredResponse;

  for (const node of layout(data)) {
    expect(node.data.width).toBe(NODE_MIN_WIDTH);
    expect(node.data.wraps).toBe(false);
  }
});

test('nodeWidth - sizes a node by its measured label between the minimum and the cap', () => {
  const measure = (value: string) => value.length * 10;

  expect(nodeWidth('AS1', '1', measure)).toBe(NODE_MIN_WIDTH);
  expect(nodeWidth('A'.repeat(15), '1', measure)).toBe(174);
  expect(nodeWidth('A'.repeat(40), '1', measure)).toBe(NODE_MAX_WIDTH);
  expect(nodeWidth('AS1', '4200000000123', measure)).toBe(170);
});

// The on-demand enrichment sets the names on the same output object (`Path`).
test('useElements - lays the graph out again when names are set on the same data', () => {
  const data = {
    routes: [route([65000, 174])],
    asn_organizations: {},
  } as unknown as StructuredResponse;
  const base = { asn: '65000', name: 'Lab' };
  let elements: ReturnType<typeof useElements> = [];
  const Probe = () => {
    elements = useElements(base, data);
    return null;
  };
  const { rerender } = renderWithProviders(createElement(Probe));
  const name = () => (elements.find(e => e.id === '174') as Node<NodeData> | undefined)?.data.name;
  expect(name()).toBe('AS174');
  const first = elements;
  rerender(createElement(Probe));
  expect(elements).toBe(first);

  data.asn_organizations = { '174': { name: 'Cogent' } } as StructuredResponse['asn_organizations'];
  rerender(createElement(Probe));
  expect(name()).toBe('Cogent');
});
