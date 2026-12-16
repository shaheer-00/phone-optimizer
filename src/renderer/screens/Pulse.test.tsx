import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Pulse } from '@renderer/screens/Pulse';
import type { DeviceInfo, DeviceMetrics, PackageInfo } from '@renderer/ui/api';

const info: DeviceInfo = {
  serial: 'RZCW71C16TT',
  model: 'Galaxy S23 Ultra',
  brand: 'samsung',
  androidVersion: '16',
  sdk: '36',
  oneui: '8.0',
  state: 'connected',
};

const metrics: DeviceMetrics = {
  ram: { usedPct: 62, usedGb: 7.4, totalGb: 12 },
  storage: { usedPct: 58, usedGb: 148, totalGb: 256 },
  battery: { levelPct: 82, temperatureC: 33.4, charging: false },
};

function pkg(name: string, risk: PackageInfo['risk'], disabled = false): PackageInfo {
  return {
    id: `com.test.${name}`, name, packageName: `com.test.${name}`, system: true, user: false,
    disabled, risk, action: 'disable', description: '', dependsOn: [], neededBy: [],
    featureTags: [], selected: false,
  };
}

const noop = () => {};

describe('Pulse', () => {
  it('shows live metrics rather than invented figures', () => {
    render(
      <Pulse connected info={info} packages={[pkg('a', 'safe')]} metrics={metrics} mock={false} onPlan={noop} onMap={noop} />,
    );
    expect(screen.getByText('62%')).toBeInTheDocument();
    expect(screen.getByText('7.4 / 12 GB')).toBeInTheDocument();
    expect(screen.getByText('58%')).toBeInTheDocument();
    expect(screen.getByText('148 / 256 GB')).toBeInTheDocument();
    expect(screen.getByText('82%')).toBeInTheDocument();
    expect(screen.getByText('on battery')).toBeInTheDocument();
    expect(screen.getByText('33.4 °C')).toBeInTheDocument();
  });

  it('says a metric is unavailable instead of guessing when it is null', () => {
    render(
      <Pulse connected info={info} packages={[]} metrics={{ ram: null, storage: null, battery: null }} mock={false} onPlan={noop} onMap={noop} />,
    );
    expect(screen.queryByText('62%')).not.toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(4);
    expect(screen.getAllByText('unavailable')).toHaveLength(4);
  });

  it('marks mock data as mock', () => {
    render(
      <Pulse connected info={info} packages={[]} metrics={metrics} mock onPlan={noop} onMap={noop} />,
    );
    expect(screen.getByText(/Showing mock data/i)).toBeInTheDocument();
  });

  it('does not claim mock data on a real connection', () => {
    render(
      <Pulse connected info={info} packages={[]} metrics={metrics} mock={false} onPlan={noop} onMap={noop} />,
    );
    expect(screen.queryByText(/Showing mock data/i)).not.toBeInTheDocument();
  });

  it('counts only safe, enabled packages as safe to go', () => {
    render(
      <Pulse
        connected info={info} metrics={metrics} mock={false} onPlan={noop} onMap={noop}
        packages={[pkg('one', 'safe'), pkg('two', 'safe', true), pkg('three', 'caution')]}
      />,
    );
    expect(screen.getByText('1 app on this phone can safely go.')).toBeInTheDocument();
  });

  it('asks for a phone when nothing is connected', () => {
    render(
      <Pulse connected={false} info={null} packages={[]} metrics={null} mock={false} onPlan={noop} onMap={noop} />,
    );
    expect(screen.getByText('Connect a phone to begin.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Plan their removal/i })).toBeDisabled();
  });
});
