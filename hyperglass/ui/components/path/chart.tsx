import { Badge, Box, Text, VStack } from '@chakra-ui/react';
import { useMemo, useState } from 'react';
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

export const Chart = (props: ChartProps): JSX.Element => {
  const { data } = props;
  const { primaryAsn, orgName } = useConfig();

  const dots = useColorToken('colors', 'blackAlpha.500', 'whiteAlpha.400');

  const elements = useElements({ asn: primaryAsn, name: orgName }, data);

  const nodes = useMemo(() => elements.filter(isNode), [elements]);
  const edges = useMemo(() => elements.filter(isEdge), [elements]);

  return (
    <ReactFlowProvider>
      <Box w="100%" h={{ base: '100vh', lg: '70vh' }} zIndex={1}>
        <ReactFlow
          snapToGrid
          nodes={nodes}
          edges={edges}
          nodeTypes={{ ASNode }}
          edgesUpdatable={false}
          nodesDraggable={false}
          nodesConnectable={false}
          minZoom={0.1}
          onInit={inst => setTimeout(() => inst.fitView(), 0)}
          proOptions={{ hideAttribution: true }}
        >
          <Background color={dots} />
          <Controls />
        </ReactFlow>
      </Box>
    </ReactFlowProvider>
  );
};

const ASNode = (props: NodeProps<NodeData>): JSX.Element => {
  const { data } = props;
  const { asn, name, width, wraps, hasChildren, hasParents } = data;
  const [open, setOpen] = useState(false);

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
        onClick={wraps ? () => setOpen(!open) : undefined}
      >
        <VStack gap={2}>
          <Tooltip
            showArrow
            content={name}
            disabled={!wraps}
            open={open}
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
