import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeConfig, renderWithProviders } from '~/__tests__/render';
import { TableCell } from '~/components/table/cell';
import { tracerouteColumns } from '~/util';
import { HostnameField, LatencyField, LossField } from './traceroute-fields';

describe('LossField', () => {
  it('supports missing and numeric loss values across requeries', () => {
    const { rerender } = renderWithProviders(<LossField loss={null} />);
    expect(screen.getByText('—')).toBeInTheDocument();
    rerender(<LossField loss={25} />);
    expect(screen.getByText('25%')).toBeInTheDocument();
    rerender(<LossField loss={null} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});

describe('HostnameField', () => {
  it('truncates against the cell width, not a fixed width or a hyphen (#796)', () => {
    const hostname = 'ae-12.r25.lsanca07.us.bb.gin.example-transit.net';
    renderWithProviders(<HostnameField hostname={hostname} />);

    const style = getComputedStyle(screen.getByText(hostname));
    // No fixed cap: the hostname takes the width the column gives it.
    expect(style.maxWidth).not.toBe('350px');
    // One clamped line that breaks at any character, so the ellipsis lands where the text
    // overflows the cell instead of at the first hyphen.
    expect(style.webkitLineClamp).toBe('1');
    expect(style.wordBreak).toBe('break-all');
  });

  it('is the one column that takes the width the others leave (#796)', () => {
    const columns = tracerouteColumns(makeConfig().web.text);
    expect(columns.filter(c => c.fillWidth).map(c => c.accessor)).toEqual(['hostname']);

    renderWithProviders(
      <table>
        <tbody>
          <tr>
            <TableCell fillWidth>fills</TableCell>
            <TableCell>shares</TableCell>
          </tr>
        </tbody>
      </table>,
    );
    // An equal 1% share would hold the hostname to the width of every other column.
    expect(getComputedStyle(screen.getByText('fills')).width).toBe('auto');
    expect(getComputedStyle(screen.getByText('shares')).width).toBe('1%');
  });
});

describe('traceroute placeholders', () => {
  const config = makeConfig({
    web: { text: { tracerouteNoValue: 'n. d.', tracerouteNoRtt: 'x' } },
  });

  it('shows web.text.traceroute_no_value for a missing value (#651)', () => {
    renderWithProviders(
      <>
        <LossField loss={null} />
        <HostnameField hostname={null} />
      </>,
      { config },
    );
    expect(screen.getAllByText('n. d.')).toHaveLength(2);
  });

  it('shows web.text.traceroute_no_rtt for a probe that timed out (#651)', () => {
    renderWithProviders(<LatencyField rtt={null} />, { config });
    expect(screen.getByText('x')).toBeInTheDocument();
  });
});
