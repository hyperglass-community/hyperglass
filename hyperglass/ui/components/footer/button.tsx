import { Button, Menu } from '@chakra-ui/react';
import { useMemo } from 'react';
import { useConfig } from '~/context';
import { Markdown } from '~/elements';
import { useColorValue, useOpposingColor, useStrf } from '~/hooks';

import type { MenuContentProps } from '@chakra-ui/react';
import type { Config } from '~/types';

interface FooterButtonProps extends Omit<MenuContentProps, 'title' | 'content'> {
  side: 'left' | 'right';
  title?: React.ReactNode;
  content: string;
}

/**
 * Filter the configuration object based on values that are strings for formatting.
 */
function getConfigFmt(config: Config): Record<string, string> {
  const fmt = {} as Record<string, string>;
  for (const [k, v] of Object.entries(config)) {
    if (typeof v === 'string') {
      fmt[k] = v;
    }
  }
  return fmt;
}

export const FooterButton = (props: FooterButtonProps): JSX.Element => {
  const { content, title, side, ...rest } = props;

  const config = useConfig();
  const strF = useStrf();
  const fmt = useMemo(() => getConfigFmt(config), [config]);
  const fmtContent = useMemo(() => strF(content, fmt), [fmt, content, strF]);

  const placement = side === 'left' ? 'top' : side === 'right' ? 'top-end' : undefined;
  const bg = useColorValue('white', 'gray.900');
  const color = useOpposingColor(bg);

  return (
    <Menu.Root positioning={{ placement }} lazyMount>
      <Menu.Trigger asChild>
        <Button
          zIndex={2}
          size={{ base: 'xs', lg: 'sm' }}
          variant="ghost"
          lineHeight={0}
          aria-label={typeof title === 'string' ? title : undefined}
        >
          {title}
        </Button>
      </Menu.Trigger>
      <Menu.Positioner>
        <Menu.Content
          px={6}
          py={4}
          bg={bg}
          // Ensure the height doesn't overtake the viewport, especially on mobile. See overflow also.
          maxH="50vh"
          color={color}
          boxShadow="2xl"
          textAlign="left"
          overflowY="auto"
          whiteSpace="normal"
          mx={{ base: 1, lg: 2 }}
          // The positioner is as wide as its content, so a percentage does not limit it. On a
          // phone, cap the menu at the viewport less the positioner's 8px shift padding and
          // this margin, on each side.
          maxW={{ base: 'calc(100vw - 1.5rem)', lg: '50vw' }}
          {...rest}
        >
          <Markdown content={fmtContent} />
        </Menu.Content>
      </Menu.Positioner>
    </Menu.Root>
  );
};
