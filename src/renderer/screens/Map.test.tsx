import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MapScreen } from '@renderer/screens/Map';
import type { PackageInfo } from '@renderer/ui/api';

function pkg(name: string, opts: Partial<PackageInfo> = {}): PackageInfo {
  return {
    id: `com.test.${name}`, name, packageName: `com.test.${name}`,
    system: true, user: false, disabled: false, risk: 'safe', action: 'disable',
    description: '', dependsOn: [], neededBy: [], featureTags: [], selected: false,
    ...opts,
  };
}

const packages: PackageInfo[] = [
  pkg('Alpha', { risk: 'safe' }),
  pkg('Bravo', { risk: 'caution', system: false, user: true }),
  pkg('Charlie', { risk: 'expert', disabled: true }),
  pkg('Delta', { risk: 'locked' }),
];

const noop = () => {};

function renderMap() {
  return render(
    <MapScreen
      packages={packages}
      selected={new Set()}
      features={new Set()}
      toggle={noop}
      addToPlan={noop}
      setFeatures={noop}
      onReview={noop}
      connected
    />,
  );
}

describe('Map filters', () => {
  it('offers every filter the app promises', () => {
    renderMap();
    for (const label of ['All', 'System', 'User', 'Disabled', 'Safe', 'Caution', 'Expert']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${label}\\b`) })).toBeInTheDocument();
    }
  });

  it('shows counts next to each filter', () => {
    renderMap();
    // All 4, System 3 (Bravo is user), User 1, Disabled 1, Safe 1, Caution 1, Expert 1
    expect(screen.getByRole('button', { name: /^All/ })).toHaveTextContent('4');
    expect(screen.getByRole('button', { name: /^System/ })).toHaveTextContent('3');
    expect(screen.getByRole('button', { name: /^User/ })).toHaveTextContent('1');
  });

  it('defaults to All', () => {
    renderMap();
    expect(screen.getByRole('button', { name: /^All/ })).toHaveAttribute('aria-pressed', 'true');
  });
});
