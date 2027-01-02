import { Button } from '@chakra-ui/react';
import { useConfig } from '~/context';
import { DynamicIcon, Tooltip } from '~/elements';

interface PathButtonProps {
  onOpen?(): void;
  /**
   * Shown but not pressable, for a result that has no AS path yet. It keeps its name and
   * its size, so the buttons next to it don't move when the path arrives.
   */
  disabled?: boolean;
  /**
   * Not shown, but still takes its space, for a result that will have no AS path. Like
   * `disabled`, it keeps the row's buttons where the other rows have them.
   */
  invisible?: boolean;
}

export const PathButton = (props: PathButtonProps): JSX.Element => {
  const { onOpen, disabled = false, invisible = false } = props;
  const { web } = useConfig();
  const label = web.text.viewAsPath;
  return (
    <Tooltip
      showArrow
      content={label}
      positioning={{ placement: 'top' }}
      disabled={disabled || invisible}
    >
      <Button
        mx={{ base: 0, sm: 1 }}
        size="sm"
        variant="ghost"
        onClick={onOpen}
        disabled={disabled || invisible}
        visibility={invisible ? 'hidden' : undefined}
        aria-hidden={invisible || undefined}
        aria-label={label}
        colorPalette="secondary"
      >
        <DynamicIcon icon={{ bi: 'BiNetworkChart' }} boxSize="16px" />
      </Button>
    </Tooltip>
  );
};
