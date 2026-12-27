import { useChakraContext } from '@chakra-ui/react';
import { useEffect, useRef } from 'react';

/**
 * Calls `onPhone` when the viewport shrinks below the `md` breakpoint, as when a phone
 * turns from landscape to portrait and the route table gives way to its cards. It only
 * reacts to a change: what renders still depends on CSS alone, so the first render
 * matches on every screen.
 */
export function usePhoneSwitch(onPhone: () => void, enabled = true): void {
  const system = useChakraContext();
  const callback = useRef(onPhone);
  callback.current = onPhone;

  useEffect(() => {
    if (!enabled || typeof window.matchMedia !== 'function') {
      return;
    }
    // "@media screen and (min-width: …)", the condition of the md styles.
    const query = window.matchMedia(system.breakpoints.up('md').replace(/^@media\s+/, ''));
    const onChange = (): void => {
      if (!query.matches) {
        callback.current();
      }
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [enabled, system]);
}
