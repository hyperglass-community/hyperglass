import { ButtonGroup, IconButton } from '@chakra-ui/react';
import { useReactFlow } from 'reactflow';
import { useConfig } from '~/context';
import { DynamicIcon } from '~/elements';

interface ControlsProps {
  /** Called when the user zooms with a button. */
  onZoom?(): void;
  /** Called when the user fits the nodes in the view. */
  onFit?(): void;
}

export const Controls = (props: ControlsProps): JSX.Element => {
  const { onZoom, onFit } = props;
  const { fitView, zoomIn, zoomOut } = useReactFlow();
  const { web } = useConfig();
  return (
    <ButtonGroup
      m={4}
      size="sm"
      right={0}
      zIndex={4}
      bottom={0}
      attached
      pos="absolute"
      variant="solid"
      colorPalette="secondary"
    >
      <IconButton
        onClick={() => {
          onZoom?.();
          zoomIn();
        }}
        aria-label={web.text.zoomIn}
      >
        <DynamicIcon icon={{ fi: 'FiPlus' }} />
      </IconButton>
      <IconButton
        onClick={() => {
          onZoom?.();
          zoomOut();
        }}
        aria-label={web.text.zoomOut}
      >
        <DynamicIcon icon={{ fi: 'FiMinus' }} />
      </IconButton>
      <IconButton
        onClick={() => {
          onFit?.();
          fitView();
        }}
        aria-label={web.text.fitNodes}
      >
        <DynamicIcon icon={{ fi: 'FiSquare' }} />
      </IconButton>
    </ButtonGroup>
  );
};
