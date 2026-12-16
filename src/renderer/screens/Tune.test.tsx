import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Tune } from '@renderer/screens/Tune';
import type { DeviceMetrics } from '@renderer/ui/api';

const metrics: DeviceMetrics = {
  ram: { usedPct: 41, usedGb: 3.3, totalGb: 8 },
  storage: { usedPct: 58, usedGb: 148, totalGb: 256 },
  battery: { levelPct: 82, temperatureC: 33.4, charging: false },
};

beforeEach(() => {
  (window as unknown as { phoneApi: unknown }).phoneApi = {
    'device:getSetting': async () => 'off',
    channels: ['device:getSetting'],
  };
});

const noop = async () => {};

describe('Tune memory card', () => {
  it('shows the RAM the phone reports, not a fixed figure', () => {
    render(<Tune serial="S1" connected packages={[]} metrics={metrics} onAction={noop} onRefreshMetrics={noop} />);
    expect(screen.getByText('3.3')).toBeInTheDocument();
    expect(screen.getByText('/ 8 GB')).toBeInTheDocument();
    expect(screen.getByText(/41% in use/)).toBeInTheDocument();
    expect(screen.queryByText('7.4')).toBeNull();
  });

  it('says the phone value is missing instead of inventing one', () => {
    render(<Tune serial="S1" connected packages={[]} metrics={{ ram: null, storage: null, battery: null }} onAction={noop} onRefreshMetrics={noop} />);
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText(/could not be read/i)).toBeInTheDocument();
    expect(screen.queryByText('7.4')).toBeNull();
  });

  it('says no phone is connected when there is nothing to read', () => {
    render(<Tune serial="" connected={false} packages={[]} metrics={null} onAction={noop} onRefreshMetrics={noop} />);
    expect(screen.getByText(/No phone connected/i)).toBeInTheDocument();
  });
});
