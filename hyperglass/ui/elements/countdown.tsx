import { Text, chakra } from '@chakra-ui/react';
import ReactCountdown, { zeroPad } from 'react-countdown';
import { Else, If, Then } from 'react-if';
import { useColorValue } from '~/hooks';

import type { CountdownRenderProps } from 'react-countdown';

interface RendererProps extends CountdownRenderProps {
  text: string;
}

interface CountdownProps {
  /**
   * When the countdown ends, in milliseconds since the epoch. A time already past renders
   * nothing, so a countdown rendered again after it ended doesn't start over.
   */
  until: number;
  text: string;
}

const Renderer = (props: RendererProps): JSX.Element => {
  const { hours, minutes, seconds, completed, text } = props;
  const time = [zeroPad(seconds)];
  minutes !== 0 && time.unshift(zeroPad(minutes));
  hours !== 0 && time.unshift(zeroPad(hours));
  const bg = useColorValue('black', 'white');
  return (
    <If condition={completed}>
      <Then>
        <Text fontSize="xs" />
      </Then>
      <Else>
        <Text fontSize="xs" color="gray.500">
          {text}
          <chakra.span fontSize="xs" color={bg}>
            {time.join(':')}
          </chakra.span>
        </Text>
      </Else>
    </If>
  );
};

export const Countdown = (props: CountdownProps): JSX.Element => {
  const { until, text } = props;
  // Keyed on the end time: react-countdown stops its timer on completion and doesn't
  // restart it when `date` changes, so a later expiry needs a new instance.
  return (
    <ReactCountdown
      key={until}
      date={until}
      daysInHours
      renderer={renderProps => <Renderer {...renderProps} text={text} />}
    />
  );
};
