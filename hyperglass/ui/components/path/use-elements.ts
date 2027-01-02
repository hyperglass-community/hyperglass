import dagre from 'dagre';
import { useMemo } from 'react';
import { useConfig } from '~/context';
import { isBGPOutput, isTracerouteOutput } from '~/types';
import { formatHopASN, formatText, isBlankValue } from '~/util';

import type { Edge, Node } from 'reactflow';
import type { Config } from '~/types';
import type { NodeData } from './chart';

interface BasePath {
  asn: string;
  name: string;
}

type FlowElement<T> = Node<T> | Edge<T>;

/** The `web.text` labels of nodes whose organisation isn't known. */
export type ElementText = Pick<Config['web']['text'], 'asPathAsn' | 'asPathIxp' | 'asPathPrivate'>;

/** Narrowest node, as wide as the `minW` the node had before it was sized by its label. */
export const NODE_MIN_WIDTH = 128;
/** Widest node. A longer name wraps onto a second line inside this width. */
export const NODE_MAX_WIDTH = 240;
const NODE_HEIGHT = 48;
/** The node's horizontal padding, `px={3}` on each side. */
const NODE_PADDING_X = 24;
/** The name's `fontSize="lg"` and the ASN badge's `fontSize="sm"`, in pixels. */
const NAME_FONT_SIZE = 18;
const ASN_FONT_SIZE = 14;
/** The ASN badge's horizontal padding. */
const BADGE_PADDING_X = 16;
/** Room for a web font that loads after the label was measured. */
const MEASURE_SLACK = 8;

/** Width in pixels of a node's name (`name`) or ASN badge text (`asn`). */
export type MeasureText = (text: string, kind: 'name' | 'asn') => number;

/**
 * A generous per-character estimate, used where no canvas is available. Too high only adds
 * space between nodes; too low only wraps a name, because the node is drawn at its layout width.
 */
export const estimateTextWidth: MeasureText = (text, kind) =>
  text.length * (kind === 'name' ? NAME_FONT_SIZE : ASN_FONT_SIZE) * 0.6;

/** Measure text with a canvas in the fonts the node is rendered in. */
function canvasTextWidth(): MeasureText {
  if (typeof document === 'undefined' || /jsdom/i.test(navigator.userAgent)) {
    return estimateTextWidth;
  }
  const context = document.createElement('canvas').getContext('2d');
  if (context === null) {
    return estimateTextWidth;
  }
  const root = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body).fontFamily;
  const mono = root.getPropertyValue('--chakra-fonts-mono').trim() || 'monospace';
  return (text, kind) => {
    context.font = kind === 'name' ? `${NAME_FONT_SIZE}px ${body}` : `${ASN_FONT_SIZE}px ${mono}`;
    return context.measureText(text).width + MEASURE_SLACK;
  };
}

/** The width a node is laid out and drawn at, from its label, between the minimum and the cap. */
export function nodeWidth(name: string, asn: string, measure: MeasureText): number {
  const content = Math.max(measure(name, 'name'), measure(asn, 'asn') + BADGE_PADDING_X);
  return Math.min(NODE_MAX_WIDTH, Math.max(NODE_MIN_WIDTH, Math.ceil(content + NODE_PADDING_X)));
}

export function useElements(base: BasePath, data: AllStructuredResponses): FlowElement<NodeData>[] {
  const { web } = useConfig();
  // The AS names can arrive after the graph opened, and they are then set on the same
  // `data` object (`Path`), as a new `asn_organizations`: so that is a dependency too.
  const names = data.asn_organizations;
  return useMemo(() => {
    return [...buildElements(base, data, web.text, canvasTextWidth())];
  }, [base, data, names, web.text]);
}

/**
 * Calculate the positions for each AS Path.
 * @see https://github.com/MrBlenny/react-flow-chart/issues/61
 */
export function* buildElements(
  base: BasePath,
  data: AllStructuredResponses,
  text: ElementText,
  measure: MeasureText = estimateTextWidth,
): Generator<FlowElement<NodeData>> {
  let asPaths: string[][] = [];
  let asnOrgs: Record<string, { name?: string; country?: string }> = {};
  // For traceroute data we may have IXPs represented as asn === 'IXP' with
  // the IXP name stored per-hop in hop.org. Collect per-path org arrays so
  // nodes for IXPs can show the proper IXP name instead of the generic
  // `web.text.as_path_ixp` label.
  const pathGroupOrgs: Record<number, Array<string | undefined>> = {};

  if (isBGPOutput(data)) {
    // Handle BGP routes with AS paths
    const { routes } = data;
    asPaths = routes
      .filter(r => r.as_path.length !== 0)
      .map(r => {
        const uniqueAsns = [...new Set(r.as_path.map(asn => String(asn)))];
        // Remove the base ASN if it's the first hop to avoid duplication
        return uniqueAsns[0] === base.asn ? uniqueAsns.slice(1) : uniqueAsns;
      })
      .filter(path => path.length > 0); // Remove empty paths

    // Get ASN organization mapping if available
    asnOrgs = data.asn_organizations || {};

    // Debug: Log BGP ASN organization data
    if (Object.keys(asnOrgs).length > 0) {
      console.debug('BGP ASN organizations loaded:', asnOrgs);
    } else {
      console.warn('BGP ASN organizations not found or empty');
    }
  } else if (isTracerouteOutput(data)) {
    // Handle traceroute hops - build AS path from hop ASNs
    const hopAsns: string[] = [];
    const hopOrgs: Array<string | undefined> = [];
    const seen = new Set<number>();
    let currentAsn = '';

    for (const hop of data.hops) {
      const asn = formatHopASN(hop.asn);
      // Responders at the same TTL are alternatives, not successive links.
      if (asn === null || seen.has(hop.hop_number)) {
        continue;
      }
      if (typeof hop.hop_number === 'number') {
        seen.add(hop.hop_number);
      }
      if (asn !== currentAsn) {
        currentAsn = asn;
        hopAsns.push(asn);
        hopOrgs.push(hop.org ?? undefined);
      }
    }

    if (hopAsns.length > 0) {
      // Remove the base ASN if it's the first hop to avoid duplication
      const removeBase = hopAsns[0] === base.asn;
      const filteredAsns = removeBase ? hopAsns.slice(1) : hopAsns;
      const filteredOrgs = removeBase ? hopOrgs.slice(1) : hopOrgs;
      if (filteredAsns.length > 0) {
        asPaths = [filteredAsns];
        pathGroupOrgs[0] = filteredOrgs;
      }
    }

    // Get ASN organization mapping if available
    asnOrgs = data.asn_organizations || {};

    // Debug: Log traceroute ASN organization data
    if (Object.keys(asnOrgs).length > 0) {
      console.debug('Traceroute ASN organizations loaded:', asnOrgs);
    } else {
      console.warn('Traceroute ASN organizations not found or empty');
    }
  }

  if (asPaths.length === 0) {
    return;
  }

  const g = new dagre.graphlib.Graph();
  g.setGraph({
    marginx: 20,
    marginy: 20,
    rankdir: 'BT',
    ranksep: NODE_HEIGHT * 2,
  });
  g.setDefaultEdgeLabel(() => ({}));

  // Each node is laid out at the width it is drawn at, so nodes at one depth never overlap.
  const widths = new Map<string, number>();
  const addNode = (id: string, asn: string, name: string) => {
    const width = nodeWidth(name, asn, measure);
    widths.set(id, width);
    g.setNode(id, { width, height: NODE_HEIGHT });
  };

  // Set the origin (i.e., the hyperglass user) at the base.
  const baseName = asnOrgs[base.asn]?.name || base.name;
  addNode(base.asn, base.asn, baseName);

  // One node per ASN, shared by every path that crosses it. IXPs carry no ASN, so
  // each distinct IXP name gets its own node.
  const nodes = new Map<string, { asn: string; name: string }>();
  const edges = new Map<string, Edge<NodeData>>();

  for (const [groupIdx, pathGroup] of asPaths.entries()) {
    let previous = base.asn;
    for (const [idx, asn] of pathGroup.entries()) {
      let node = asn;
      const orgName = asnOrgs[asn]?.name;
      let name =
        typeof orgName === 'string' && !isBlankValue(orgName)
          ? orgName
          : asn === '0'
            ? text.asPathPrivate
            : formatText(text.asPathAsn, { asn });
      if (asn === 'IXP') {
        const ixpName = pathGroupOrgs[groupIdx]?.[idx];
        name = typeof ixpName === 'string' && !isBlankValue(ixpName) ? ixpName : text.asPathIxp;
        node = `IXP-${name}`;
      }
      if (!nodes.has(node)) {
        nodes.set(node, { asn, name });
        addNode(node, asn, name);
      }
      const id = `e${previous}-${node}`;
      if (previous !== node && !edges.has(id)) {
        g.setEdge(previous, node);
        edges.set(id, { id, source: previous, target: node });
      }
      previous = node;
    }
  }

  // Now that that nodes are added, create the layout.
  dagre.layout(g);

  const hasChildren = new Set([...edges.values()].map(edge => edge.source));

  for (const edge of edges.values()) {
    yield edge;
  }

  for (const [id, { asn, name }] of [
    [base.asn, { asn: base.asn, name: baseName }] as const,
    ...nodes,
  ]) {
    const position = g.node(id);
    const width = widths.get(id) ?? NODE_MIN_WIDTH;
    yield {
      id,
      type: 'ASNode',
      position: { x: position.x - width / 2, y: position.y - NODE_HEIGHT / 2 },
      data: {
        asn: `${asn}`,
        name,
        width,
        wraps: measure(name, 'name') + NODE_PADDING_X > width,
        hasChildren: hasChildren.has(id),
        hasParents: id !== base.asn,
      },
    };
  }
}
