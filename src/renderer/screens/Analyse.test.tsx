import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { Analyse } from '@renderer/screens/Analyse';
import type { AnalyseResult } from '@renderer/ui/api';

const data: AnalyseResult = {
  report: {
    apps: [
      { packageName: 'com.instagram.android', uid: 10101, system: false, installer: 'com.android.vending', permissions: [], batteryMah: 142, usageMs: 8_040_000 },
      { packageName: 'com.google.android.gms', uid: 10102, system: true, installer: 'com.android.vending', permissions: ['android.permission.ACCESS_FINE_LOCATION'], batteryMah: 101, usageMs: 0 },
      { packageName: 'com.totally.fine', uid: 10103, system: false, installer: null, permissions: ['android.permission.RECEIVE_SMS', 'android.permission.BIND_ACCESSIBILITY_SERVICE'], batteryMah: 61, usageMs: 120_000 },
    ],
    wakeLocks: [{ name: '*job*/com.instagram.android', ms: 1_800_000 }],
    capacityMah: 5000,
    drainMah: 812,
    readErrors: [],
  },
  findings: [{
    packageName: 'com.totally.fine', level: 'high', score: 7,
    reasons: ['Can read everything on screen through accessibility', 'Can read or send text messages'],
  }],
  groups: [{ group: 'camera', label: 'Camera', count: 2, systemCount: 1, apps: [] }],
};

const run = vi.fn(async (_s: string) => data);

describe('Analyse', () => {
  it('refuses without a phone', () => {
    render(<Analyse serial="" connected={false} run={run} />);
    expect(screen.getByText(/Connect a phone first/i)).toBeInTheDocument();
  });

  it('scans on connect and shows the summary', async () => {
    render(<Analyse serial="S1" connected run={run} />);
    await waitFor(() => expect(run).toHaveBeenCalledWith('S1'));
    expect(await screen.findByText('812')).toBeInTheDocument();
    expect(screen.getByText('worth checking')).toBeInTheDocument();
  });

  it('explains a finding in plain words, without the word malware', async () => {
    const { container } = render(<Analyse serial="S1" connected run={run} />);
    expect((await screen.findAllByText('com.totally.fine')).length).toBeGreaterThan(0);
    expect(screen.getByText(/Look closely/i)).toBeInTheDocument();
    expect(screen.getByText(/read everything on screen/i)).toBeInTheDocument();
    // The word may only appear in the disclaimer, never as a verdict.
    expect(container.textContent?.toLowerCase()).not.toMatch(/malware (detected|found)/);
    expect(screen.getByText(/not a malware verdict/i)).toBeInTheDocument();
  });

  it('ranks battery use and labels system apps', async () => {
    render(<Analyse serial="S1" connected run={run} />);
    expect(await screen.findByText('Battery')).toBeInTheDocument();
    const rows = screen.getAllByText(/com\.(instagram|google)/);
    expect(rows.length).toBeGreaterThan(0);
    expect(screen.getAllByText('system').length).toBeGreaterThan(0);
  });

  it('can hide system apps', async () => {
    render(<Analyse serial="S1" connected run={run} />);
    await screen.findByText('com.google.android.gms');
    fireEvent.click(screen.getByRole('checkbox', { name: /Include system apps/i }));
    await waitFor(() => expect(screen.queryByText('com.google.android.gms')).toBeNull());
  });

  it('shows what it could not read instead of zeros', async () => {
    const partial: AnalyseResult = {
      ...data,
      report: { ...data.report, readErrors: ['usage stats'], apps: [] },
    };
    render(<Analyse serial="S1" connected run={async () => partial} />);
    expect(await screen.findByText(/Could not read: usage stats/i)).toBeInTheDocument();
    expect(screen.getByText(/Usage stats could not be read/i)).toBeInTheDocument();
  });
});
