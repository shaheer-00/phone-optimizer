import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SlowPhone } from '@renderer/screens/SlowPhone';
import type { DiagnoseReport, PackageInfo, SlowOptions, SlowPlan, SlowRunReport } from '@renderer/ui/api';

function pkg(name: string, over: Partial<PackageInfo> = {}): PackageInfo {
  return {
    id: name, name, packageName: `com.test.${name}`, system: false, user: true, disabled: false,
    risk: 'caution', action: 'disable', description: '', dependsOn: [], neededBy: [],
    featureTags: [], selected: false, ...over,
  };
}

const packages: PackageInfo[] = [
  pkg('whatsapp'),
  pkg('dialsystem', { system: true, user: false }),
];

const emptyPlan: SlowPlan = {
  appOps: [], settings: [], renderer: null, displayScaleFactor: null, netPolicyRestrictBackground: false,
  revertUpdates: [], compileApps: [], maintenance: false, skipped: [],
};

const fullPlan: SlowPlan = {
  ...emptyPlan,
  appOps: [{ packageName: 'com.test.whatsapp', op: 'WAKE_LOCK', mode: 'deny' }],
  settings: [{ scope: 'system', key: 'peak_refresh_rate', value: '60' }],
  renderer: 'skiavk',
  displayScaleFactor: 0.85,
};
fullPlan.maintenance = true;

const loadPlan = vi.fn(async (_s: string, _o: SlowOptions) => fullPlan);
const runPlan = vi.fn(async (_s: string, _o: SlowOptions): Promise<SlowRunReport> => ({
  ran: [], backupId: 'b1', counts: { appOps: 1, settings: 1, apps: 0, commands: 2 }, failed: 0, skipped: [],
}));
const diagnose = vi.fn(async (_s: string): Promise<DiagnoseReport> => ({
  storage: [{ label: 'App Size', bytes: 19_327_352_832 }],
  wakeLocks: [{ name: '*job*/sync', ms: 1_800_000 }],
  renderer: { setting: null, prop: 'skiagl' },
}));

function renderScreen(over: Partial<React.ComponentProps<typeof SlowPhone>> = {}) {
  return render(
    <SlowPhone serial="S1" connected packages={packages} loadPlan={loadPlan} runPlan={runPlan} diagnose={diagnose} {...over} />,
  );
}

async function next(times = 1) {
  for (let i = 0; i < times; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
}

describe('Slow Phone', () => {
  it('refuses to plan without a phone', () => {
    renderScreen({ connected: false, serial: '' });
    expect(screen.getByText(/Connect a phone first/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Apply changes/i })).toBeNull();
  });

  it('walks six steps', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    expect(screen.getByText(/Step 1 of 6/)).toBeInTheDocument();
    await next(5);
    expect(screen.getByText(/Step 6 of 6/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });

  it('shows the diagnosis it read from the phone', async () => {
    renderScreen();
    fireEvent.click(screen.getByRole('button', { name: /Run diagnosis/i }));
    expect(await screen.findByText('App Size')).toBeInTheDocument();
    expect(screen.getByText('18.0 GB')).toBeInTheDocument();
    expect(screen.getByText('*job*/sync')).toBeInTheDocument();
    expect(screen.getByText('30m')).toBeInTheDocument();
  });

  it('always states what each change costs', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    await next(); // background step
    expect(screen.getByText(/some apps will not refresh/i)).toBeInTheDocument();
    await next(); // screen step
    expect(screen.getByText(/text is slightly softer/i)).toBeInTheDocument();
  });

  it('offers only apps the user installed as guard targets', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    await next();
    expect(screen.getByRole('checkbox', { name: /Guard whatsapp/i })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Guard dialsystem/i })).toBeNull();
  });

  it('keeps Apply disabled when the plan changes nothing', async () => {
    const emptyLoad = vi.fn(async () => emptyPlan);
    renderScreen({ loadPlan: emptyLoad });
    await waitFor(() => expect(emptyLoad).toHaveBeenCalled());
    await next(5);
    expect(screen.getByRole('button', { name: /Apply changes/i })).toBeDisabled();
  });

  it('offers renderer backends and says a restart undoes them', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    await next(3); // graphics step
    for (const label of ['Leave alone', 'Skia GL', 'Skia Vulkan', 'ANGLE']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${label}$`) })).toBeInTheDocument();
    }
    expect(screen.getByText(/restart puts the\s+renderer back/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Skia Vulkan$/ }));
    await waitFor(() => expect(loadPlan.mock.calls.at(-1)?.[1].renderer).toBe('skiavk'));
  });

  it('offers to re-apply the renderer when the phone connects', async () => {
    const setReapply = vi.fn(async () => ({ ok: true }));
    (window as unknown as { phoneApi: unknown }).phoneApi = {
      'app:getPrefs': async () => ({ reapplyRenderer: null }),
      'app:setReapply': setReapply,
      channels: ['app:getPrefs', 'app:setReapply'],
    };
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    await next(3); // graphics step
    const box = screen.getByRole('checkbox', { name: /Re-apply when this phone connects/i });
    expect(box).toBeDisabled(); // nothing to re-apply until a renderer is chosen

    fireEvent.click(screen.getByRole('button', { name: /^Skia Vulkan$/ }));
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Re-apply when this phone connects/i })).toBeEnabled());
    fireEvent.click(screen.getByRole('checkbox', { name: /Re-apply when this phone connects/i }));
    await waitFor(() => expect(setReapply).toHaveBeenCalledWith('skiavk'));
  });

  it('asks before running and sends the chosen options', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    await next(5);
    fireEvent.click(screen.getByRole('button', { name: /Apply changes/i }));
    expect(screen.getByText(/This changes the phone now/i)).toBeInTheDocument();
    expect(runPlan).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Yes, apply to this phone/i }));
    await waitFor(() => expect(runPlan).toHaveBeenCalled());
    expect(runPlan.mock.calls[0][1].wakeLockGuard).toBe(true);
  });

  it('reports the snapshot it wrote', async () => {
    renderScreen();
    await waitFor(() => expect(loadPlan).toHaveBeenCalled());
    await next(5);
    fireEvent.click(screen.getByRole('button', { name: /Apply changes/i }));
    fireEvent.click(screen.getByRole('button', { name: /Yes, apply to this phone/i }));
    expect(await screen.findByText('b1')).toBeInTheDocument();
  });
});
