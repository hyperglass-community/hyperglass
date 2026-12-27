import { Flex, HStack, Icon } from '@chakra-ui/react';
import { useMemo } from 'react';
import { FiCode } from 'react-icons/fi';
import { GoLinkExternal } from 'react-icons/go';
import { useConfig } from '~/context';
import { useColorValue } from '~/hooks';
import { isLink, isMenu } from '~/types';
import { FooterButton } from './button';
import { ColorModeToggle } from './color-mode';
import { FooterLink } from './link';

import type { Link, Menu } from '~/types';

type MenuItems = (Link | Menu)[];

function buildItems(links: Link[], menus: Menu[]): [MenuItems, MenuItems] {
  const leftLinks = links.filter(link => link.side === 'left');
  const leftMenus = menus.filter(menu => menu.side === 'left');
  const rightLinks = links.filter(link => link.side === 'right');
  const rightMenus = menus.filter(menu => menu.side === 'right');

  const left = [...leftLinks, ...leftMenus].sort((a, b) => (a.order > b.order ? 1 : -1));
  const right = [...rightLinks, ...rightMenus].sort((a, b) => (a.order > b.order ? 1 : -1));
  return [left, right];
}

const LinkOnSide = (props: { item: ArrayElement<MenuItems>; side: 'left' | 'right' }) => {
  const { item, side } = props;
  if (isLink(item)) {
    const icon = item.showIcon ? <Icon as={GoLinkExternal} /> : undefined;
    return <FooterLink key={item.title} href={item.url} title={item.title} icon={icon} />;
  }
  if (isMenu(item)) {
    return <FooterButton key={item.title} side={side} content={item.content} title={item.title} />;
  }
};

export const Footer = (): JSX.Element => {
  const { web, content } = useConfig();

  const footerBg = useColorValue('blackAlpha.50', 'whiteAlpha.100');
  const footerColor = useColorValue('black', 'white');

  // Breakpoint choices are CSS media queries, not JS: the prerendered page is the first
  // paint, and it has no viewport to read. The icons are imported, not loaded by name, so
  // that the prerendered page has them too.
  const size = { base: 4, lg: 6 };

  const [left, right] = useMemo(() => buildItems(web.links, web.menus), [web.links, web.menus]);

  return (
    <HStack
      px={6}
      py={4}
      w="100%"
      zIndex={1}
      as="footer"
      bg={footerBg}
      whiteSpace="nowrap"
      color={footerColor}
      // On a phone the items wrap onto more rows, so that each one stays on the screen
      // however many are configured. From `lg` up they share one row, with the spacer
      // pushing the right side's items to the right.
      display="flex"
      flexWrap={{ base: 'wrap', lg: 'nowrap' }}
      columnGap={{ base: 2, lg: 6 }}
      rowGap={{ base: 1, lg: 6 }}
      justifyContent={{ base: 'center', lg: 'space-between' }}
    >
      {left.map(item => (
        <LinkOnSide key={item.title} item={item} side="left" />
      ))}
      <Flex
        p={0}
        flex="1 0 auto"
        maxWidth="100%"
        mr="auto"
        display={{ base: 'none', lg: 'flex' }}
      />
      {right.map(item => (
        <LinkOnSide key={item.title} item={item} side="right" />
      ))}
      {web.credit.enable && (
        <FooterButton
          key="credit"
          side="right"
          content={content.credit}
          title={<Icon as={FiCode} boxSize={size} />}
        />
      )}

      <ColorModeToggle size={size} />
    </HStack>
  );
};
