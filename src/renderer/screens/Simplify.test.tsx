import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Simplify } from '@renderer/screens/Simplify';
import type { GrandmaOptions, GrandmaPlan, GrandmaRunReport } from '@renderer/ui/api';

const plan: GrandmaPlan = {
  removals: [
    { packageName: 'com.bloat.one', name: 'Bloat One', risk: 'safe' },
    { packageName: 'com.bloat.two', name: 'Bloat Two', risk: 'safe' },
  ],
  disables: [{ packageName: 'com.bloat.three', name: 'Bloat Three', risk: 'caution' }],
  skipped: [{ packageName: 'com.needy', reason: 'another installed app depends on it' }],
  privacy: [{ packageName: 'com.bank.app', op: 'CAMERA', mode: 'deny', reason: 'not needed' }],
  setup: [{ scope: 'system', key: 'font_scale', value: '1.15', label: 'Larger text' }],
  protected: ['com.android.dialer', 'com.android.mms', 'com.android.inputmethod.latin'],
};

const loadPlan = vi.fn(async (_s: string, _o: GrandmaOptions) => plan);
const runPlan = vi.fn(async (_s: string, _o: GrandmaOptions): Promise<GrandmaRunReport> => ({
  ran: [], skipped: [], backupId: 'b1', counts: { removed: 2, disabled: 1, appOps: 1, settings: 1 }, failed: 0,
  verify: { missing: [], healed: [] },
}));

function renderScreen(over: Partial<React.ComponentProps<typeof Simplify>> = {}) {
  return render(<Simplify serial="S1" connected loadPlan={loadPlan} runPlan={runPlan} {...over} />);
}

async function next(times = 1) {
  for (let i = 0; i < times; i++) {
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  }
}

describe('Grandma Mode', () => {
  it('refuses to plan without a phone', () => {
    renderScreen({ connected: false, serial: '' });
    expect(screen.getByText(/Connect a phone first/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Run simplify/i })).toBeNull();
  });

  it('walks through the steps and says where you are', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    expect(screen.getByText(/Step 1 of 5/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();

    await next();
    expect(screen.getByText(/Step 2 of 5/)).toBeInTheDocument();
    await next(3);
    expect(screen.getByText(/Step 5 of 5/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText(/Step 4 of 5/)).toBeInTheDocument();
  });

  it('offers the three levels on the first step', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    for (const label of ['Gentle', 'Standard', 'Aggressive']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${label}`) })).toBeInTheDocument();
    }
  });

  it('shows what will be removed, disabled and kept on the apps step', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    await next();
    expect(await screen.findByText(/Bloat One/)).toBeInTheDocument();
    expect(screen.getByText(/Bloat Three/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Kept no matter what/i }));
    expect(screen.getByText('com.android.dialer')).toBeInTheDocument();
  });

  it('unticking a row takes it out of the plan', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    await next();
    fireEvent.click(await screen.findByRole('checkbox', { name: /Remove Bloat One/i }));
    await waitFor(() => expect(screen.queryByText(/Bloat One/)).toBeNull());
    expect(screen.getByText('1 app')).toBeInTheDocument();
  });

  it('warns about what breaks only when the Play switch is on', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    const play = screen.getByRole('checkbox', { name: /Remove Google Play services/i });
    expect(play).toBeDisabled();
    expect(screen.queryByText(/stops receiving app updates/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Aggressive/ }));
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Remove Google Play services/i })).toBeEnabled());
    fireEvent.click(screen.getByRole('checkbox', { name: /Remove Google Play services/i }));
    expect(screen.getByText(/stops receiving app updates/i)).toBeInTheDocument();
  });

  it('asks for confirmation before running, and sends the unticked list', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    await next();
    fireEvent.click(await screen.findByRole('checkbox', { name: /Remove Bloat Two/i }));
    await next(3);

    fireEvent.click(screen.getByRole('button', { name: /Run simplify/i }));
    expect(screen.getByText(/This changes the phone now/i)).toBeInTheDocument();
    expect(runPlan).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Yes, simplify this phone/i }));
    await waitFor(() => expect(runPlan).toHaveBeenCalled());
    expect(runPlan.mock.calls[0][1].unticked).toContain('com.bloat.two');
  });

  it('reports the verification result and flags anything healed', async () => {
    runPlan.mockResolvedValueOnce({
      ran: [], skipped: [], backupId: 'b1', counts: { removed: 2, disabled: 1, appOps: 0, settings: 0 }, failed: 0,
      verify: { missing: ['com.android.mms'], healed: ['com.android.mms'] },
    });
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    await next(4);
    fireEvent.click(screen.getByRole('button', { name: /Run simplify/i }));
    fireEvent.click(screen.getByRole('button', { name: /Yes, simplify this phone/i }));
    expect(await screen.findByText(/Put back/i)).toBeInTheDocument();
    expect(screen.getByText(/com.android.mms/)).toBeInTheDocument();
  });

  it('never claims the phone will be faster', async () => {
    const { container } = renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    expect(container.textContent?.toLowerCase()).not.toMatch(/\bfaster\b(?![- ]feeling)/);
  });
});
