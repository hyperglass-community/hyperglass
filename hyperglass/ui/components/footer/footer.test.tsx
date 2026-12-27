import { ChakraProvider } from '@chakra-ui/react';
import { act, render } from '@testing-library/react';
// @ts-expect-error: the UI has no `@types/react-dom`, so `react-dom/server` is untyped.
import { renderToString } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeConfig } from '~/__tests__/render';
import { HyperglassContext } from '~/context';
import { makeSystem } from '~/util';
import { Footer } from './footer';

// The UI is a static export: the footer is prerendered when the UI is built, with no
// viewport, and hydrated in the visitor's browser. Whatever the prerendered markup shows
// is the first paint, so it must already be the footer the visitor ends up with.

const { matchMedia } = window;

// The fixture's one link is on the left; add one on the right, as in the issue.
const config = makeConfig({
  web: {
    links: [
      {
        title: 'PeeringDB',
        url: 'https://www.peeringdb.com',
        side: 'left',
        order: 0,
        showIcon: true,
      },
      {
        title: 'Status',
        url: 'https://status.example.com',
        side: 'right',
        order: 1,
        showIcon: true,
      },
    ],
  },
});

function tree(): JSX.Element {
  return (
    <HyperglassContext.Provider value={config}>
      <ChakraProvider value={makeSystem(config.web.theme)}>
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

/** The rendered footer, or an error if there is none. */
function footerOf(container: HTMLElement): HTMLElement {
  const footer = container.querySelector('footer');
  if (footer === null) {
    throw new Error('no footer rendered');
  }
  return footer;
}

/**
 * The footer's items and everything inside them, such as their icons, each as its depth,
 * tag and classes, which carry its size and display.
 */
function layout(container: HTMLElement): string[] {
  const walk = (element: Element, depth: number): string[] =>
    Array.from(element.children)
      .filter(child => child.tagName !== 'STYLE')
      .flatMap(child => [
        `${depth} ${child.tagName} ${child.getAttribute('class') ?? ''}`,
        ...walk(child, depth + 1),
      ]);
  return walk(footerOf(container), 0);
}

/** The footer prerendered as the UI build does, with no viewport and no JavaScript. */
function prerender(): HTMLElement {
  const container = document.createElement('div');
  // Chakra's `useLayoutEffect` calls warn when rendered on the server; silence them.
  const serverWarnings = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  container.innerHTML = renderToString(tree());
  serverWarnings.mockRestore();
  document.body.appendChild(container);
  return container;
}

/** The declarations for `element`'s own class, at the base breakpoint and from `lg` up. */
function rules(element: Element | null | undefined): { base: string; lg: string } {
  const css = Array.from(document.querySelectorAll('style'))
    .map(style => style.textContent ?? '')
    .join('\n');
  const name = element?.getAttribute('class')?.split(' ').pop() ?? 'missing';
  const blocks = (prefix: string) =>
    Array.from(css.matchAll(new RegExp(`${prefix}\\.${name}\\{([^}]*)\\}`, 'g')), m => m[1]);
  // A rule directly inside a media query follows its `(…){`; any other is unconditional.
  const base = blocks('(?<!\\)\\{)').join(';');
  const lg = blocks('@media screen and \\(min-width: 62rem\\)\\{').join(';');
  return { base, lg };
}

// Load the footer's icon families first, so that an icon that would only appear after
// hydration appears within the test, whichever test runs first.
beforeAll(async () => {
  await Promise.all([import('react-icons/fi'), import('react-icons/go'), import('react-icons/hi')]);
});

afterEach(() => {
  window.matchMedia = matchMedia;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('Footer', () => {
  it('prerenders its icons', () => {
    const footer = footerOf(prerender());
    const links = Array.from(footer.querySelectorAll('a'));
    expect(links.map(link => link.title)).toEqual(['PeeringDB', 'Status']);
    for (const link of links) {
      expect(link.querySelector('svg')).not.toBeNull();
    }
    // The credit button and the color mode toggle show only an icon, and come last.
    const [credit, toggle] = Array.from(footer.querySelectorAll(':scope > button')).slice(-2);
    expect(toggle?.getAttribute('aria-label')).toBe('Switch to dark mode');
    expect(credit?.querySelector('svg')).not.toBeNull();
    expect(toggle?.querySelector('svg')).not.toBeNull();
  });

  it.each([
    ['desktop', 1440],
    ['mobile', 375],
  ])('keeps the prerendered layout after hydrating on %s', async (_, width) => {
    const container = prerender();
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

    // The spacer that pushes the right side's items to the right shows from `lg` up.
    const spacer = rules(footer?.querySelector(':scope > div'));
    expect(spacer.base).toMatch(/display:none/);
    expect(spacer.lg).toMatch(/display:flex/);

    // The buttons are `xs` on a phone and `sm` from `lg` up.
    const button = rules(footer?.querySelector('button'));
    expect(button.base).toMatch(/font-size:var\(--chakra-font-sizes-xs\)/);
    expect(button.lg).toMatch(/font-size:var\(--chakra-font-sizes-sm\)/);
  });

  // Issue #871: on a phone, a footer with many items ran off the right edge on one row.
  it('wraps its items onto more rows below `lg`, and keeps one row from `lg` up', () => {
    const { container } = render(tree());
    const footer = rules(container.querySelector('footer'));
    expect(footer.base).toMatch(/display:flex/);
    expect(footer.base).toMatch(/flex-wrap:wrap/);
    expect(footer.base).not.toMatch(/display:inline-block/);
    expect(footer.base).not.toMatch(/overflow/);
    expect(footer.lg).toMatch(/flex-wrap:nowrap/);
    expect(footer.lg).toMatch(/justify-content:space-between/);
    // Each item stays on one line, so a row breaks between items, never inside one.
    expect(footer.base).toMatch(/white-space:nowrap/);
  });

  it('caps an open menu at the viewport width on a phone', async () => {
    const menus = makeConfig({
      web: { menus: [{ title: 'Terms', content: 'Terms text', side: 'right', order: 0 }] },
    });
    const { container } = render(
      <HyperglassContext.Provider value={menus}>
        <ChakraProvider value={makeSystem(menus.web.theme)}>
          <Footer />
        </ChakraProvider>
      </HyperglassContext.Provider>,
    );
    const trigger = container.querySelector<HTMLButtonElement>('footer button[aria-label="Terms"]');
    expect(trigger).not.toBeNull();
    await act(async () => {
      trigger?.click();
    });
    const content = document.querySelector('[data-scope="menu"][data-part="content"]');
    expect(content).not.toBeNull();
    const menu = rules(content);
    expect(menu.base).toMatch(/max-width:calc\(100vw - 1\.5rem\)/);
    expect(menu.lg).toMatch(/max-width:50vw/);
  });
});
