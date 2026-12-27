import { Button, Stack, Text, VStack, useDisclosure } from '@chakra-ui/react';
import { Fragment, useMemo, useState } from 'react';
import { Prompt } from '~/components';
import { useConfig } from '~/context';
import { DynamicIcon } from '~/elements';
import { useColorValue, useStrf, useWtf } from '~/hooks';

interface UserIPProps {
  setTarget(target: string): void;
}

/**
 * Let a long address wrap after its colons. Without a break opportunity a full IPv6
 * address is wider than the dialog on a phone and pushes the buttons past its edges.
 */
function breakAtColons(address: string): React.ReactNode {
  const parts = address.split(':');
  return parts.map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one address are fixed.
    <Fragment key={index}>
      {part}
      {index < parts.length - 1 && (
        <>
          :<wbr />
        </>
      )}
    </Fragment>
  ));
}

/**
 * Styles for an address button: it is never wider than the dialog, a long address wraps
 * inside it instead of widening it, and its arrow keeps its size.
 */
const addressButtonProps = {
  size: 'sm',
  fontSize: 'xs',
  fontFamily: 'mono',
  justifyContent: 'space-between',
  maxW: '100%',
  h: 'auto',
  minH: '9',
  py: '1.5',
  whiteSpace: 'normal',
  textAlign: 'start',
  overflowWrap: 'anywhere',
} as const;

export const UserIP = (props: UserIPProps): JSX.Element => {
  const { setTarget } = props;
  const { onOpen, ...disclosure } = useDisclosure();
  const strF = useStrf();
  const { web } = useConfig();

  const errorColor = useColorValue('red.500', 'red.300');

  const noIPv4 = strF(web.text.noIp, { protocol: 'IPv4' });
  const noIPv6 = strF(web.text.noIp, { protocol: 'IPv6' });

  const [ipv4, ipv6, query] = useWtf();

  const hasResult = useMemo(
    () => (!ipv4.isError || !ipv6.isError) && (ipv4.data?.ip !== null || ipv6.data?.ip !== null),
    [ipv4, ipv6],
  );

  const show4 = useMemo(() => !ipv4.isError && ipv4.data?.ip !== null, [ipv4]);
  const show6 = useMemo(() => !ipv6.isError && ipv6.data?.ip !== null, [ipv6]);

  // The external lookup sends the visitor's address to a third party, so ask first.
  const [confirmed, setConfirmed] = useState(web.myIp !== 'external');

  function handleOpen(): void {
    onOpen();
    if (confirmed) {
      query();
    }
  }

  function handleConfirm(): void {
    setConfirmed(true);
    query();
  }

  if (web.myIp === 'off') {
    return <></>;
  }

  return (
    <Prompt
      trigger={
        <Button size="sm" onClick={handleOpen}>
          {web.text.ipButton}
        </Button>
      }
      onOpen={handleOpen}
      {...disclosure}
    >
      {!confirmed ? (
        <VStack w="100%" gap={4} justify="center">
          <Text fontSize="sm" textAlign="center">
            {web.text.ipLookupNotice}
          </Text>
          <Button size="sm" colorPalette="primary" onClick={handleConfirm}>
            {web.text.ipLookupConfirm}
          </Button>
        </VStack>
      ) : (
        <VStack w="100%" gap={4} justify="center">
          {hasResult && (
            <Text fontSize="sm" textAlign="center">
              {web.text.ipSelect}
            </Text>
          )}
          <Stack gap={2} maxW="100%">
            {show4 && (
              <Button
                {...addressButtonProps}
                colorPalette="primary"
                disabled={ipv4.isError}
                loading={ipv4.isLoading}
                onClick={() => {
                  ipv4?.data?.ip && setTarget(ipv4.data.ip);
                  disclosure.onClose();
                }}
              >
                <span>{ipv4?.data?.ip ? breakAtColons(ipv4.data.ip) : noIPv4}</span>
                <DynamicIcon icon={{ fa: 'FaArrowCircleRight' }} boxSize="18px" />
              </Button>
            )}
            {show6 && (
              <Button
                {...addressButtonProps}
                colorPalette="secondary"
                disabled={ipv6.isError}
                loading={ipv6.isLoading}
                onClick={() => {
                  ipv6?.data?.ip && setTarget(ipv6.data.ip);
                  disclosure.onClose();
                }}
              >
                <span>{ipv6?.data?.ip ? breakAtColons(ipv6.data.ip) : noIPv6}</span>
                <DynamicIcon icon={{ fa: 'FaArrowCircleRight' }} boxSize="18px" />
              </Button>
            )}
            {!hasResult && (
              <Text fontSize="sm" textAlign="center" color={errorColor}>
                {web.text.ipError}
              </Text>
            )}
          </Stack>
        </VStack>
      )}
    </Prompt>
  );
};
