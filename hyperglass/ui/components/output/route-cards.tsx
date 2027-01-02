import { Box, Flex, Text, VisuallyHidden, chakra } from '@chakra-ui/react';
import { Fragment, useId, useState } from 'react';
import { useConfig } from '~/context';
import { DynamicIcon } from '~/elements';
import { useColorValue, useOpposingColor } from '~/hooks';
import { formatAsnOrg, formatRPKIState, isBlankValue, parseCommunity } from '~/util';
import { Cell } from './cell';
import { ASPath, MonoField, RPKIState } from './fields';

import type { Cell as TableCell, Row } from 'react-table';
import type { CellRenderProps } from '~/types';

interface RouteCardsProps {
  rows: Row<Route>[];
  rawData: StructuredResponse;
}

interface RouteCardDetailProps {
  row: Row<Route>;
  rawData: StructuredResponse;
}

interface RouteCardProps extends RouteCardDetailProps {
  /** The first card of a run of routes for one prefix. */
  runStart: boolean;
  /** Set apart from the card before it, which is for another prefix. */
  spaced: boolean;
}

interface CommunityListProps {
  label: string;
  /** Names the route in the toggle's accessible name, so each card's toggle is distinct. */
  context: string;
  communities: string[];
}

/**
 * Fields with a place of their own on the card, so the attribute grid leaves them out.
 * Extended communities sit in the grid while there are none, and in a list of their own
 * under the communities once there are.
 */
const PLACED = new Set<string>([
  'prefix',
  'active',
  'rpki_state',
  'as_path',
  'next_hop',
  'communities',
]);

/** Address fields, which take a whole row of the attribute grid so they never break. */
const ADDRESSES = new Set<string>(['source_rid', 'peer_rid']);

/** The props `Cell` takes for one of a row's cells, as the table passes them. */
function cellProps(cell: TableCell<Route>): CellRenderProps {
  const { column, row, value } = cell as unknown as CellRenderProps;
  return { column, row, value };
}

/** A missing value, which the table shows as a blank or as nothing. */
function isBlank(id: string, value: unknown): boolean {
  if (id === 'communities' || id === 'ext_communities') {
    return !Array.isArray(value) || value.length === 0;
  }
  return isBlankValue(value) || (id === 'age' && value === -1);
}

/**
 * An address, or a community code, that breaks onto another line only after a colon: an
 * IPv4 address never breaks, and a long IPv6 address breaks between its groups.
 */
const Breakable = (props: { value: string }): JSX.Element => {
  const parts = String(props.value).split(':');
  return (
    <>
      {parts.map((part, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed string.
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && (
            <>
              :<wbr />
            </>
          )}
        </Fragment>
      ))}
    </>
  );
};

/**
 * A route's communities, listed inline under a toggle in place of the table's floating
 * menu. Each community shows its code, with its name beside it when the parser sent one.
 */
const CommunityList = (props: CommunityListProps): JSX.Element => {
  const { label, context, communities } = props;
  const [open, setOpen] = useState(false);
  const listId = useId();
  // At least 4.5:1 on the light and the dark card.
  const accent = useColorValue('primary.700', 'primary.300');
  const muted = useColorValue('blackAlpha.700', 'whiteAlpha.700');
  // A community is listed once, as in the table's menu (#654).
  const unique = [...new Set(communities)];

  return (
    <Box>
      <chakra.button
        type="button"
        display="flex"
        w="100%"
        minH="44px"
        alignItems="center"
        justifyContent="space-between"
        fontSize="sm"
        fontWeight="semibold"
        color={accent}
        borderRadius="sm"
        cursor="pointer"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
        _focusVisible={{ boxShadow: 'outline', outline: 'none' }}
      >
        <span>
          {`${label} (${unique.length})`}
          <VisuallyHidden>{`, ${context}`}</VisuallyHidden>
        </span>
        <DynamicIcon
          icon={{ fa: 'FaChevronDown' }}
          boxSize={3}
          transform={open ? 'rotate(180deg)' : undefined}
          transition="transform 0.15s"
          aria-hidden
        />
      </chakra.button>
      {/* Two columns: the codes line up on the left, each name sits beside its code and
          wraps in its own column. The code column takes at most 60% of the width, so a
          long code breaks after its colons and leaves room for the names; a code without
          a name takes the whole row. The rows render once the list is open. */}
      <chakra.ul
        id={listId}
        role="list"
        hidden={!open}
        display={open ? 'grid' : 'none'}
        gridTemplateColumns="fit-content(60%) minmax(0, 1fr)"
        columnGap={3}
        rowGap={1.5}
        m={0}
        mb={1}
        p={0}
        listStyleType="none"
      >
        {open &&
          unique.map(community => {
            const { code, name } = parseCommunity(community);
            return (
              <chakra.li
                key={community}
                display="grid"
                gridTemplateColumns="subgrid"
                gridColumn="1 / -1"
                alignItems="baseline"
              >
                <Text
                  fontFamily="mono"
                  fontSize="sm"
                  overflowWrap="anywhere"
                  gridColumn={name === null ? '1 / -1' : undefined}
                >
                  <Breakable value={code} />
                </Text>
                {name !== null && (
                  <Text fontSize="xs" color={muted} overflowWrap="anywhere">
                    {name}
                  </Text>
                )}
              </chakra.li>
            );
          })}
      </chakra.ul>
    </Box>
  );
};

/**
 * The rest of a route, below its path: its next hop, attributes and communities. It
 * renders only while its card is open, so a page of closed cards stays small.
 */
const RouteCardDetail = (props: RouteCardDetailProps): JSX.Element => {
  const { row, rawData } = props;
  const { web } = useConfig();
  const isFiltered = Boolean(row.original.filtered);

  const divider = useColorValue('blackAlpha.100', 'whiteAlpha.100');
  const muted = useColorValue('blackAlpha.700', 'whiteAlpha.700');
  const blank = useColorValue('gray.600', 'gray.500');

  const cells = new Map(row.cells.map(cell => [cell.column.id, cell]));
  const prefix = cells.get('prefix');
  const nextHop = cells.get('next_hop');
  const communities = cells.get('communities');
  const extList = cells.get('ext_communities');
  const extCommunities =
    extList && !isBlank('ext_communities', extList.value) ? extList : undefined;
  const attributes = row.cells.filter(
    cell => !PLACED.has(cell.column.id) && cell !== extCommunities,
  );
  const nextHopOrg = formatAsnOrg(row.original.next_hop_asn, row.original.next_hop_org);
  const lists = [communities, extCommunities].filter(cell => typeof cell !== 'undefined');
  // The route, as the visible prefix and next hop name it, or else its place in the list.
  const context =
    [prefix?.value, nextHop?.value].filter(v => !isBlankValue(v)).join(' ') || `#${row.index + 1}`;
  const blankValue = <MonoField v={null} color={isFiltered ? undefined : blank} />;
  const label = isFiltered ? undefined : muted;

  return (
    <>
      {nextHop && (
        <Text mt={2} fontSize="sm" color={label}>
          {`${nextHop.column.Header} `}
          {isBlankValue(nextHop.value) ? (
            blankValue
          ) : (
            <Text
              as="span"
              fontFamily="mono"
              whiteSpace={nextHop.value.includes(':') ? undefined : 'nowrap'}
            >
              <Breakable value={nextHop.value} />
            </Text>
          )}
          {nextHopOrg !== null && ` · ${nextHopOrg}`}
        </Text>
      )}
      {attributes.length > 0 && (
        <chakra.dl
          display="grid"
          gridTemplateColumns="repeat(3, minmax(0, 1fr))"
          gap={2}
          mt={3}
          pt={3}
          borderTopWidth="1px"
          borderColor={divider}
        >
          {attributes.map(cell => {
            const id = cell.column.id;
            const isAddress = ADDRESSES.has(id);
            let value = <Cell data={cellProps(cell)} rawData={rawData} />;
            if (isBlank(id, cell.value)) {
              value = blankValue;
            } else if (isAddress) {
              value = <MonoField v={<Breakable value={cell.value} />} />;
            }
            return (
              <Box key={id} minW={0} gridColumn={isAddress ? '1 / -1' : undefined}>
                <chakra.dt fontSize="xs" color={label}>
                  {cell.column.Header as string}
                </chakra.dt>
                <chakra.dd m={0}>{value}</chakra.dd>
              </Box>
            );
          })}
        </chakra.dl>
      )}
      {lists.map(cell => (
        <Box key={cell.column.id} mt={2} pt={1} borderTopWidth="1px" borderColor={divider}>
          {isBlank(cell.column.id, cell.value) ? (
            <Text fontSize="sm" py={2} color={label}>
              {web.text.noCommunities}
            </Text>
          ) : (
            <CommunityList
              label={cell.column.Header as string}
              context={context}
              communities={cell.value}
            />
          )}
        </Box>
      ))}
    </>
  );
};

/**
 * One route as a card: the prefix, a badge when it is the active route and its RPKI state,
 * then its AS path. The header is a button that opens the rest of the route below the
 * path: its next hop, attributes and communities. Every part comes from a visible table
 * column, with the column's label and the table's own cell renderer, so a column the table
 * hides is hidden here too.
 */
const RouteCard = (props: RouteCardProps): JSX.Element => {
  const { row, rawData, runStart, spaced } = props;
  const { web } = useConfig();
  const isBest = Boolean(row.values.active);
  const isFiltered = Boolean(row.original.filtered);

  const border = useColorValue('blackAlpha.200', 'whiteAlpha.200');
  const bestEdge = useColorValue('green.500', 'green.300');
  const badgeColor = useOpposingColor(bestEdge);
  // The table's colour, one shade darker on the light card to reach 4.5:1.
  const filteredText = useColorValue('filtered.600', 'filtered.500');
  const [open, setOpen] = useState(false);
  const detailId = useId();

  const cells = new Map(row.cells.map(cell => [cell.column.id, cell]));
  const prefix = cells.get('prefix');
  const rpki = cells.get('rpki_state');
  const asPath = cells.get('as_path');
  const nextHop = cells.get('next_hop');
  // The header button names its route with what the header doesn't show: the next hop,
  // or else the route's place in the list, so each card's button is distinct.
  const headerContext =
    nextHop && !isBlankValue(nextHop.value) ? nextHop.value : `#${row.index + 1}`;

  return (
    <Box
      as="li"
      data-prefix={row.original.prefix}
      data-run-start={runStart || undefined}
      data-best={isBest || undefined}
      // A run of routes for one prefix is set apart from the run before it.
      mt={spaced ? 4 : undefined}
      borderWidth="1px"
      borderColor={isBest ? bestEdge : border}
      borderLeftWidth={isBest ? '4px' : '1px'}
      borderRadius="md"
      // The containing block of the visually hidden tooltip text in the fields (#865).
      position="relative"
      p={3}
      color={isFiltered ? filteredText : undefined}
    >
      {/* The path's links sit outside the button, so they open without toggling the card. */}
      <chakra.button
        type="button"
        data-testid="route-card-toggle"
        display="flex"
        alignItems="center"
        gap={2}
        w="100%"
        minH="44px"
        textAlign="left"
        borderRadius="sm"
        cursor="pointer"
        aria-expanded={open}
        aria-controls={detailId}
        onClick={() => setOpen(!open)}
        _focusVisible={{ boxShadow: 'outline', outline: 'none' }}
      >
        {prefix && (
          <Text as="span" flex="1" minW={0} fontFamily="mono" fontWeight="semibold">
            <Breakable value={prefix.value} />
          </Text>
        )}
        {isBest && (
          <Text
            as="span"
            px={2}
            borderRadius="full"
            bg={bestEdge}
            color={badgeColor}
            fontSize="xs"
            fontWeight="bold"
            textTransform="uppercase"
            letterSpacing="wide"
          >
            {web.text.routeBest}
          </Text>
        )}
        {rpki && (
          <Flex as="span" align="center" gap={1} ml={prefix ? undefined : 'auto'}>
            <VisuallyHidden>{`${rpki.column.Header}:`}</VisuallyHidden>
            <RPKIState state={rpki.value} active={false} />
            <Text as="span" fontSize="xs">
              {formatRPKIState(rpki.value, web.text)}
            </Text>
          </Flex>
        )}
        <VisuallyHidden>{`, ${headerContext}`}</VisuallyHidden>
        <DynamicIcon
          icon={{ fa: 'FaChevronDown' }}
          boxSize={3}
          flexShrink={0}
          ml={prefix || rpki || isBest ? undefined : 'auto'}
          transform={open ? 'rotate(180deg)' : undefined}
          transition="transform 0.15s"
          aria-hidden
        />
      </chakra.button>
      {asPath && (
        <Box mt={1}>
          <VisuallyHidden>{`${asPath.column.Header}:`}</VisuallyHidden>
          <ASPath path={asPath.value} active={false} asnOrgs={rawData.asn_organizations} wrap />
        </Box>
      )}
      {/* Empty while the card is closed: the container stays for `aria-controls`. */}
      <Box id={detailId} hidden={!open} data-testid="route-card-detail">
        {open && <RouteCardDetail row={row} rawData={rawData} />}
      </Box>
    </Box>
  );
};

/**
 * The routes of one page of the route table as a list of cards, for a phone. Routes stay
 * in the table's order. Each card names its prefix, so a run of routes for the same prefix
 * is set apart by a wider gap, not a heading.
 */
export const RouteCards = (props: RouteCardsProps): JSX.Element => {
  const { rows, rawData } = props;

  return (
    <Flex
      as="ul"
      role="list"
      direction="column"
      gap={2}
      m={0}
      p={0}
      listStyleType="none"
      data-testid="route-cards"
    >
      {rows.map((row, i) => {
        const runStart = i === 0 || rows[i - 1].original.prefix !== row.original.prefix;
        return (
          <RouteCard
            key={row.id}
            row={row}
            rawData={rawData}
            runStart={runStart}
            spaced={runStart && i > 0}
          />
        );
      })}
    </Flex>
  );
};
