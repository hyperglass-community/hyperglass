import { Flex, IconButton } from '@chakra-ui/react';
import { AnimatePresence } from 'motion/react';
import { useConfig } from '~/context';
import { AnimatedDiv, DynamicIcon } from '~/elements';
import { useColorValue, useFormState, useOpposingColor } from '~/hooks';

import type { FlexProps } from '@chakra-ui/react';

interface ResetButtonProps extends FlexProps {
  developerMode: boolean;
  resetForm(): void;
}

export const ResetButton = (props: ResetButtonProps): JSX.Element => {
  const { developerMode, resetForm, ...rest } = props;
  const { web } = useConfig();
  const status = useFormState(s => s.status);
  const bg = useColorValue('primary.500', 'primary.300');
  const color = useOpposingColor(bg);
  return (
    <AnimatePresence>
      {status === 'results' && (
        // Below `lg` the results and their tags fill the width, so a floating button would
        // cover them (#867). There it sits in the page flow above the results, by the left
        // edge. From `lg` they leave a side margin, and the button floats there as before.
        <AnimatedDiv
          bg={bg}
          zIndex={4}
          boxSize={12}
          color={color}
          flexShrink={0}
          alignSelf="flex-start"
          left={{ lg: 0 }}
          bottom={{ lg: 24 }}
          position={{ base: 'relative', lg: 'fixed' }}
          animate={{ x: 0 }}
          exit={{ x: '-100%' }}
          borderRightRadius="md"
          initial={{ x: '-100%' }}
          mb={developerMode ? { base: 0, lg: 14 } : undefined}
          transition={{ duration: 0.15, ease: [0.4, 0, 0.2, 1] }}
        >
          <Flex boxSize="100%" justifyContent="center" alignItems="center" {...rest}>
            <IconButton
              lineHeight={0}
              color="current"
              unstyled
              aria-label={web.text.resetForm}
              onClick={resetForm}
            >
              <DynamicIcon icon={{ fa: 'FaAngleLeft' }} boxSize={8} />
            </IconButton>
          </Flex>
        </AnimatedDiv>
      )}
    </AnimatePresence>
  );
};
