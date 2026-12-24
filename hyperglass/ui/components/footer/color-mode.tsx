import { Button, Icon } from '@chakra-ui/react';
import { forwardRef } from 'react';
import { HiMoon, HiSun } from 'react-icons/hi';
import { Case, Switch } from 'react-if';
import { Tooltip } from '~/elements';
import { useColorMode, useColorValue, useOpposingColor } from '~/hooks';

import type { ButtonProps, IconProps } from '@chakra-ui/react';

interface ColorModeToggleProps extends Omit<ButtonProps, 'size'> {
  size?: IconProps['boxSize'];
}

export const ColorModeToggle = forwardRef<HTMLButtonElement, ColorModeToggleProps>(
  (props: ColorModeToggleProps, ref) => {
    const { size = '1.5rem', ...rest } = props;
    const { colorMode, toggleColorMode } = useColorMode();

    const bg = useColorValue('primary.500', 'yellow.300');
    const color = useOpposingColor(bg);
    const label = useColorValue('Switch to dark mode', 'Switch to light mode');

    return (
      <Tooltip
        showArrow
        positioning={{ placement: 'top-end' }}
        content={label}
        bg={bg}
        color={color}
      >
        <Button
          ref={ref}
          size={{ base: 'xs', lg: 'sm' }}
          title={label}
          variant="ghost"
          aria-label={label}
          _hover={{ color: bg }}
          color="currentColor"
          onClick={toggleColorMode}
          {...rest}
        >
          <Switch>
            <Case condition={colorMode === 'light'}>
              <Icon as={HiMoon} boxSize={size} />
            </Case>
            <Case condition={colorMode === 'dark'}>
              <Icon as={HiSun} boxSize={size} />
            </Case>
          </Switch>
        </Button>
      </Tooltip>
    );
  },
);
