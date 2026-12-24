import { chakra } from '@chakra-ui/react';
import { useColorValue } from '~/hooks';

import type { BoxProps } from '@chakra-ui/react';

interface TableCellProps extends Omit<BoxProps, 'align'> {
  bordersVertical?: [boolean, number];
  align?: 'left' | 'right' | 'center';
  dimText?: boolean;
  /** Take the width the other columns leave, instead of an equal share. */
  fillWidth?: boolean;
}

export const TableCell = (props: TableCellProps): JSX.Element => {
  const {
    bordersVertical = [false, 0],
    align,
    dimText = false,
    fillWidth = false,
    ...rest
  } = props;
  const [doVerticalBorders, index] = bordersVertical;
  const borderLeftColor = useColorValue('blackAlpha.100', 'whiteAlpha.100');
  const filteredTextColor = useColorValue('filtered.400', 'filtered.500');

  let borderProps = {};
  if (doVerticalBorders && index !== 0) {
    borderProps = { borderLeft: '1px solid', borderLeftColor };
  }

  return (
    <chakra.td
      p={4}
      m={0}
      w={fillWidth ? 'auto' : '1%'}
      textAlign={align}
      whiteSpace="nowrap"
      color={dimText ? filteredTextColor : undefined}
      {...borderProps}
      {...rest}
    />
  );
};
