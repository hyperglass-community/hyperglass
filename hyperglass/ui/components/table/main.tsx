import { Box, Flex, Text } from '@chakra-ui/react';
import { useRef } from 'react';
import { Else, If, Then } from 'react-if';
import { usePagination, useSortBy, useTable } from 'react-table';
import { useConfig } from '~/context';
import { CardBody, CardFooter, CardHeader, DynamicIcon } from '~/elements';
import { useMobile, usePhoneSwitch, useStrf } from '~/hooks';
import { TableBody } from './body';
import { TableIconButton } from './button';
import { TableCell } from './cell';
import { TableHead } from './head';
import { PageSelect } from './page-select';
import { TableRow } from './row';
import { TableMain } from './table';

import type { PluginHook, Row, TableOptions } from 'react-table';
import type { CellRenderProps, TableColumn, Theme } from '~/types';

interface TableProps<T extends object = Route> {
  data: T[];
  striped?: boolean;
  columns: TableColumn<T>[];
  heading?: React.ReactNode;
  bordersVertical?: boolean;
  bordersHorizontal?: boolean;
  Cell?: React.FC<CellRenderProps<T>>;
  rowHighlightProp?: keyof T;
  rowHighlightBg?: Theme.ColorNames;
  /**
   * Renders the rows of the current page another way below the `md` breakpoint, where the
   * table is hidden. The rows keep the table's sort order and share its page controls.
   * CSS switches between the two, so the first render matches on every screen.
   */
  Cards?: React.FC<{ rows: Row<T>[] }>;
}

export const Table = <T extends object = Route>(props: TableProps<T>): JSX.Element => {
  const {
    data,
    columns,
    heading,
    Cell,
    Cards,
    rowHighlightBg,
    striped = false,
    rowHighlightProp,
    bordersVertical = false,
    bordersHorizontal = false,
  } = props;

  const isMobile = useMobile();
  const { web } = useConfig();
  const strF = useStrf();

  const defaultColumn = {
    minWidth: 100,
    width: 150,
    maxWidth: 300,
  };

  const hiddenColumns = [] as string[];

  for (const col of columns) {
    if (col.hidden) {
      hiddenColumns.push(String(col.accessor));
    }
  }

  const options = {
    columns,
    defaultColumn,
    data,
    initialState: {
      hiddenColumns,
      pageSize: 50, // Default to 50 rows instead of default 10
    },
  } as TableOptions<T>;

  const plugins = [useSortBy, usePagination] as PluginHook<T>[];

  const instance = useTable<T>(options, ...plugins);

  const {
    page,
    gotoPage,
    nextPage,
    pageCount,
    prepareRow,
    canNextPage,
    pageOptions,
    setPageSize,
    headerGroups,
    previousPage,
    getTableProps,
    canPreviousPage,
    state: { pageIndex, pageSize },
  } = instance;

  // With `Cards`, CSS shows the table at md and up and the cards below it, so the first
  // render matches on every screen and nothing flashes when it hydrates. The hidden view
  // is `display: none`, which also keeps it out of the accessibility tree, so a screen
  // reader meets each route once. The md rules apply to screens only: print the table.
  const hasCards = typeof Cards !== 'undefined';
  const tableDisplay = hasCards && {
    display: { base: 'none', md: 'block' },
    _print: { display: 'block' },
  };
  // Below md the cards sit in the result panel directly, without the table's border.
  const bodyFrame = hasCards && {
    borderWidth: { base: 0, md: '1px' },
    _print: { borderWidth: '1px' },
  };
  const footerFrame = hasCards && { px: { base: 0, md: 4 } };

  // When the table gives way to the cards with focus inside it, focus would be left on a
  // hidden element, and the browser then drops it to the page: move it to the first
  // focusable element in the cards, the first card's toggle for the route cards. An open
  // menu of a cell holds focus in a portal outside the table, so focus inside an element
  // that a control in the table names with `aria-controls` counts as inside the table.
  // The menu closes on the same change and hands focus back to its trigger in the table
  // a moment later, so focus that enters the table soon after the change moves on as well.
  const cardsRef = useRef<HTMLDivElement>(null);
  usePhoneSwitch(() => {
    const table = cardsRef.current?.parentElement?.querySelector('table');
    if (!table) {
      return;
    }
    const controlled = Array.from(table.querySelectorAll('[aria-controls]'), control =>
      control.getAttribute('aria-controls'),
    );
    const inTable = (el: Element | null): boolean => {
      for (let node = el; node !== null; node = node.parentElement) {
        if (node === table || (node.id !== '' && controlled.includes(node.id))) {
          return true;
        }
      }
      return false;
    };
    const moveFocus = (): void => {
      if (inTable(document.activeElement)) {
        cardsRef.current
          ?.querySelector<HTMLElement>('button, a[href], select, input, [tabindex="0"]')
          ?.focus();
      }
    };
    moveFocus();
    table.addEventListener('focusin', moveFocus);
    setTimeout(() => table.removeEventListener('focusin', moveFocus), 1000);
  }, hasCards);

  return (
    <CardBody {...bodyFrame}>
      {heading && <CardHeader>{heading}</CardHeader>}
      {/* No key= on the mapped rows and cells below: react-table supplies each key through
          the spread get*Props() result. */}
      <TableMain {...getTableProps()} {...tableDisplay}>
        <TableHead>
          {headerGroups.map((headerGroup, i) => (
            // biome-ignore lint/correctness/useJsxKeyInIterable: react-table passes key in getHeaderGroupProps()
            <TableRow index={i} {...headerGroup.getHeaderGroupProps()}>
              {headerGroup.headers.map(column => (
                // biome-ignore lint/correctness/useJsxKeyInIterable: react-table passes key in getHeaderProps()
                <TableCell
                  as="th"
                  align={column.align}
                  fillWidth={column.fillWidth}
                  {...column.getHeaderProps()}
                  {...column.getSortByToggleProps()}
                >
                  <Text fontSize="sm" fontWeight="bold" display="inline-block">
                    {column.render('Header') as React.ReactNode}
                  </Text>
                  <If condition={column.isSorted}>
                    <Then>
                      <If condition={column.isSortedDesc}>
                        <Then>
                          <DynamicIcon icon={{ fa: 'FaChevronDown' }} boxSize={4} ml={1} />
                        </Then>
                        <Else>
                          <DynamicIcon icon={{ fa: 'FaChevronRight' }} boxSize={4} ml={1} />
                        </Else>
                      </If>
                    </Then>
                    <Else>{''}</Else>
                  </If>
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableHead>
        <TableBody>
          {page.map((row, key) => {
            prepareRow(row);
            const dimText = Boolean((row.original as { filtered?: boolean }).filtered);
            return (
              // biome-ignore lint/correctness/useJsxKeyInIterable: react-table passes key in getRowProps()
              <TableRow
                index={key}
                doStripe={striped}
                highlightBg={rowHighlightBg}
                doHorizontalBorders={bordersHorizontal}
                highlight={rowHighlightProp ? Boolean(row.values[String(rowHighlightProp)]) : false}
                dimText={dimText}
                {...row.getRowProps()}
              >
                {row.cells.map((cell, i) => {
                  const { column, row, value } = cell as unknown as CellRenderProps<T>;
                  return (
                    // biome-ignore lint/correctness/useJsxKeyInIterable: react-table passes key in getCellProps()
                    <TableCell
                      align={cell.column.align}
                      fillWidth={cell.column.fillWidth}
                      bordersVertical={[bordersVertical, i]}
                      dimText={dimText}
                      {...cell.getCellProps()}
                    >
                      {typeof Cell !== 'undefined' ? (
                        <Cell column={column} row={row} value={value} />
                      ) : (
                        (cell.render('Cell') as React.ReactNode)
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            );
          })}
        </TableBody>
      </TableMain>
      {hasCards && (
        <Box
          display={{ md: 'none' }}
          _print={{ display: 'none' }}
          w="100%"
          data-testid="table-cards"
          ref={cardsRef}
        >
          <Cards
            rows={page.map(row => {
              prepareRow(row);
              return row;
            })}
          />
        </Box>
      )}
      <CardFooter {...footerFrame}>
        <Flex direction="row">
          <TableIconButton
            mr={2}
            onClick={() => gotoPage(0)}
            disabled={!canPreviousPage}
            aria-label={web.text.firstPage}
            icon={<DynamicIcon icon={{ fi: 'FiChevronsLeft' }} boxSize={4} />}
          />
          <TableIconButton
            mr={2}
            onClick={() => previousPage()}
            disabled={!canPreviousPage}
            aria-label={web.text.previousPage}
            icon={<DynamicIcon icon={{ fa: 'FaChevronLeft' }} boxSize={3} />}
          />
        </Flex>
        <Flex justifyContent="center" alignItems="center">
          <Text fontSize="sm" mr={4} whiteSpace="nowrap">
            {strF(web.text.pageCount, { page: pageIndex + 1, pages: pageOptions.length })}
          </Text>
          {!isMobile && (
            <PageSelect
              value={pageSize}
              onChange={e => {
                setPageSize(Number(e.target.value));
              }}
            />
          )}
        </Flex>
        <Flex direction="row">
          <TableIconButton
            ml={2}
            onClick={nextPage}
            disabled={!canNextPage}
            aria-label={web.text.nextPage}
            icon={<DynamicIcon icon={{ fa: 'FaChevronRight' }} boxSize={3} />}
          />
          <TableIconButton
            ml={2}
            disabled={!canNextPage}
            aria-label={web.text.lastPage}
            icon={<DynamicIcon icon={{ fi: 'FiChevronsRight' }} boxSize={4} />}
            onClick={() => gotoPage(pageCount ? pageCount - 1 : 1)}
          />
        </Flex>
      </CardFooter>
    </CardBody>
  );
};
