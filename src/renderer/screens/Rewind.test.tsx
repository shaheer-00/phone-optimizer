import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Rewind } from '@renderer/screens/Rewind';

const backups = [
  {
    id: 'b-new', deviceSerial: 'S1', timestamp: '2026-12-15T10:00:00Z',
    packages: [{ packageName: 'com.a', enabled: true }, { packageName: 'com.b', enabled: false }],
    changes: {
      essentials: {},
      appOps: [{ packageName: 'com.a', op: 'CAMERA', prior: 'allow' }],
      settings: [{ scope: 'global', key: 'zen_mode', prior: '1' }],
      wm: { size: null, density: '420' },
    },
  },
  {
    id: 'b-old', deviceSerial: 'S1', timestamp: '2026-12-14T10:00:00Z',
    packages: [{ packageName: 'com.a', enabled: true }],
  },
];

beforeEach(() => {
  (window as unknown as { phoneApi: unknown }).phoneApi = {
    'backup:list': async () => backups,
    channels: ['backup:list'],
  };
});

describe('Rewind snapshots', () => {
  it('says what each snapshot actually contains', async () => {
    render(<Rewind serial="S1" connected onRestore={async () => {}} />);
    expect(await screen.findByText(/Slow Phone · 1 of 2 apps enabled/)).toBeInTheDocument();
    expect(screen.getByText(/1 app-op/)).toBeInTheDocument();
    expect(screen.getByText(/1 setting/)).toBeInTheDocument();
    expect(screen.getByText(/display size/)).toBeInTheDocument();
  });

  it('marks a plain snapshot as packages only', async () => {
    render(<Rewind serial="S1" connected onRestore={async () => {}} />);
    expect(await screen.findByText(/Manual snapshot · 1 of 1 apps enabled · packages only/)).toBeInTheDocument();
  });
});
