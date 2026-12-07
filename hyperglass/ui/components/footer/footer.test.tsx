import { ChakraProvider } from '@chakra-ui/react';
import { act, render } from '@testing-library/react';
// @ts-expect-error: the UI has no `@types/react-dom`, so `react-dom/server` is untyped.
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testConfig } from '~/__tests__/render';
import { HyperglassContext } from '~/context';
import { makeSystem } from '~/util';
import { Footer } from './footer';

// The UI is a static export: the footer is prerendered when the UI is built, with no
// viewport, and hydrated in the visitor's browser. Whatever the prerendered markup shows
// is the first paint, so it must already be the footer the visitor ends up with.

const { matchMedia } = window;

function tree(): JSX.Element {
  return (
    <HyperglassContext.Provider value={testConfig}>
      <ChakraProvider value={makeSystem(testConfig.web.theme)}>
        <Footer />
      </ChakraProvider>
    </HyperglassContext.Provider>
  );
}

/** A browser as wide as `width`: every `(min-width: …)` query up to it matches. */
function setViewport(width: number): void {
  window.matchMedia = (query: string): MediaQueryList => {
    const min = /min-width:\s*([\d.]+)(px|em|rem)/.exec(query);
    const px = min === null ? 0 : Number(min[1]) * (min[2] === 'px' ? 1 : 16);
    return {
      matches: min !== null && width >= px,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    };
  };
}

/** The footer's items, each as its tag and classes, which carry its size and display. */
function layout(container: HTMLElement): string[] {
  const footer = container.querySelector('footer');
  if (footer === null) {
    throw new Error('no footer rendered');
  }
  return Array.from(footer.children)
    .filter(child => child.tagName !== 'STYLE')
    .map(child => `${child.tagName} ${child.getAttribute('class') ?? ''}`);
}

afterEach(() => {
  window.matchMedia = matchMedia;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('Footer', () => {
  it.each([
    ['desktop', 1440],
    ['mobile', 375],
  ])('keeps the prerendered layout after hydrating on %s', async (_, width) => {
    const container = document.createElement('div');
    // Chakra's `useLayoutEffect` calls warn when rendered on the server; silence them.
    const serverWarnings = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    container.innerHTML = renderToString(tree());
    serverWarnings.mockRestore();
    document.body.appendChild(container);
    const firstPaint = layout(container);

    setViewport(width);
    const errors = vi.spyOn(console, 'error');
    // `hydrate: true` hydrates the markup with `hydrateRoot`, as the browser does.
    render(tree(), { container, hydrate: true });
    // Let the effects that read the viewport run and re-render.
    await act(async () => undefined);

    expect(layout(container)).toEqual(firstPaint);
    const hydrationErrors = errors.mock.calls.filter(call =>
      /hydrat/i.test(call.map(String).join(' ')),
    );
    expect(hydrationErrors).toEqual([]);
  });

  it('switches between the mobile and desktop layouts with CSS media queries', () => {
    const { container } = render(tree());
    const footer = container.querySelector('footer');
    const css = Array.from(document.querySelectorAll('style'))
      .map(style => style.textContent ?? '')
      .join('\n');
    /** The declarations for `element`'s own class, at the base breakpoint and from `lg` up. */
    const rules = (element: Element | null | undefined) => {
      const name = element?.getAttribute('class')?.split(' ').pop() ?? 'missing';
      const blocks = (prefix: string) =>
        Array.from(css.matchAll(new RegExp(`${prefix}\\.${name}\\{([^}]*)\\}`, 'g')), m => m[1]);
      // A rule directly inside a media query follows its `(…){`; any other is unconditional.
      const base = blocks('(?<!\\)\\{)').join(';');
      const lg = blocks('@media screen and \\(min-width: 62rem\\)\\{').join(';');
      return { base, lg };
    };

    // The spacer that pushes the right side's items to the right shows from `lg` up.
    const spacer = rules(footer?.querySelector(':scope > div'));
    expect(spacer.base).toMatch(/display:none/);
    expect(spacer.lg).toMatch(/display:flex/);

    // The buttons are `xs` on a phone and `sm` from `lg` up.
    const button = rules(footer?.querySelector('button'));
    expect(button.base).toMatch(/font-size:var\(--chakra-font-sizes-xs\)/);
    expect(button.lg).toMatch(/font-size:var\(--chakra-font-sizes-sm\)/);
  });
});
