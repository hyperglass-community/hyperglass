import { Badge, Box, Text, VStack } from '@chakra-ui/react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import ReactFlow, {
  Background,
  ReactFlowProvider,
  Handle,
  Position,
  isNode,
  isEdge,
} from 'reactflow';
import { useConfig } from '~/context';
import { Tooltip } from '~/elements';
import { useColorToken, useColorValue } from '~/hooks';
import { Controls } from './controls';
import { useElements } from './use-elements';
import { useFitView } from './use-fit-view';

import type { NodeProps as ReactFlowNodeProps } from 'reactflow';

interface ChartProps {
  data: AllStructuredResponses;
}

interface NodeProps<D extends unknown> extends Omit<ReactFlowNodeProps, 'data'> {
  data: D;
}

export interface NodeData {
  asn: string;
  name: string;
  /** The width the node was laid out at, in pixels. The node is drawn at exactly this width. */
  width: number;
  /** The name is wider than the node and wraps, so the full name is also offered in a tooltip. */
  wraps: boolean;
  hasChildren: boolean;
  hasParents?: boolean;
}

/**
 * Counts the times the user tapped the background, panned or zoomed. Each node closes its
 * name tooltip when the count changes.
 */
const CloseNamesContext = createContext(0);

export const Chart = (props: ChartProps): JSX.Element => {
  const { data } = props;
  const { primaryAsn, orgName } = useConfig();

  const dots = useColorToken('colors', 'blackAlpha.500', 'whiteAlpha.400');

  // The same object for every render, so a render of the chart doesn't lay the graph out again.
  const base = useMemo(() => ({ asn: primaryAsn, name: orgName }), [primaryAsn, orgName]);
  const elements = useElements(base, data);

  const nodes = useMemo(() => elements.filter(isNode), [elements]);
  const edges = useMemo(() => elements.filter(isEdge), [elements]);

  // Where the nodes are and how wide: it changes when AS names arrive after the graph opened.
  const layout = useMemo(
    () => nodes.map(n => `${n.id}:${n.position.x}:${n.position.y}:${n.data.width}`).join('|'),
    [nodes],
  );
  // The user panned or zoomed, so the view is theirs until they fit the nodes again.
  const moved = useRef(false);

  const [closeNames, setCloseNames] = useState(0);
  const closeName = useCallback(() => setCloseNames(count => count + 1), []);
  // A pan or a zoom sends a move for every frame: only its first one closes the tooltips.
  const moving = useRef(false);

  return (
    <ReactFlowProvider>
      <CloseNamesContext.Provider value={closeNames}>
        <Box w="100%" h={{ base: '100vh', lg: '70vh' }} zIndex={1}>
          <ReactFlow
            snapToGrid
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgesUpdatable={false}
            nodesDraggable={false}
            nodesConnectable={false}
            minZoom={0.1}
            onInit={inst => setTimeout(() => inst.fitView(), 0)}
            onPaneClick={closeName}
            // Only a pan or a zoom by the user has an event: a press that moves nothing
            // sends no move, and a fit or a zoom button sends one with no event.
            onMove={event => {
              if (event != null && !moving.current) {
                moving.current = true;
                moved.current = true;
                closeName();
              }
            }}
            onMoveEnd={() => {
              moving.current = false;
            }}
            proOptions={{ hideAttribution: true }}
          >
            <Background color={dots} />
            <Controls
              onZoom={() => {
                moved.current = true;
              }}
              onFit={() => {
                moved.current = false;
              }}
            />
            <FitView layout={layout} moved={moved} />
          </ReactFlow>
        </Box>
      </CloseNamesContext.Provider>
    </ReactFlowProvider>
  );
};

/** Fits the view again when the layout changes. A child of `ReactFlow`, for its store. */
const FitView = (props: { layout: string; moved: { readonly current: boolean } }): null => {
  useFitView(props.layout, props.moved);
  return null;
};

const ASNode = (props: NodeProps<NodeData>): JSX.Element => {
  const { data } = props;
  const { asn, name, width, wraps, hasChildren, hasParents } = data;
  const [open, setOpen] = useState(false);
  const closeNames = useContext(CloseNamesContext);
  const closedAt = useRef(closeNames);
  useEffect(() => {
    if (closedAt.current !== closeNames) {
      closedAt.current = closeNames;
      setOpen(false);
    }
  }, [closeNames]);
  // Whether the tooltip was open when the press began. A tap toggles from that, whatever
  // the press itself did to the tooltip before its click arrived.
  const wasOpen = useRef(false);

  const color = useColorValue('black', 'white');
  const bg = useColorValue('white', 'whiteAlpha.200');

  return (
    <>
      {hasChildren && <Handle type="source" position={Position.Top} />}
      <Box
        py={2}
        px={3}
        bg={bg}
        w={`${width}px`}
        minH={8}
        color={color}
        boxShadow="md"
        borderRadius="md"
        onPointerDownCapture={
          wraps
            ? () => {
                wasOpen.current = open;
              }
            : undefined
        }
        onClick={wraps ? () => setOpen(!wasOpen.current) : undefined}
      >
        <VStack gap={2}>
          <Tooltip
            showArrow
            content={name}
            disabled={!wraps}
            open={open}
            // A touchscreen opens and closes the tooltip by the tap alone (`onClick` above).
            // Closing on the press as well would let the click of a second tap open it again.
            closeOnPointerDown={false}
            closeOnClick={false}
            onOpenChange={details => setOpen(details.open)}
          >
            <Text fontSize="lg" textAlign="center" lineClamp={2} wordBreak="break-word" maxW="100%">
              {name}
            </Text>
          </Tooltip>
          <Badge fontFamily="mono" fontWeight="normal" fontSize="sm" colorPalette="primary">
            {asn}
          </Badge>
        </VStack>
      </Box>
      {hasParents && <Handle type="target" position={Position.Bottom} />}
    </>
  );
};

// One object for every render: React Flow mounts its nodes again when this changes.
const nodeTypes = { ASNode };
