import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  api,
  type DiagnoseReport,
  type PackageInfo,
  type SlowOptions,
  type SlowPlan,
  type SlowRunReport,
} from '../ui/api';
import { SLOW_ROWS, isSlowPlanEmpty } from '@shared/slow';

const STEPS = ['Diagnose', 'Background', 'Screen', 'Graphics', 'Network', 'Storage'] as const;

type Phase = 'plan' | 'confirm' | 'running' | 'done';

function gb(bytes: number): string {
  const v = bytes / 1024 ** 3;
  return v >= 1 ? `${v.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

function dur(ms: number): string {
  const m = Math.floor(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

function trade(key: string): { gain: string; loss: string; danger?: boolean } {
  const row = SLOW_ROWS.find((r) => r.key === key);
  return { gain: row?.gain ?? '', loss: row?.loss ?? '', danger: row?.danger };
}

export function SlowPhone(props: {
  serial: string;
  connected: boolean;
  packages: PackageInfo[];
  loadPlan?: (serial: string, opts: SlowOptions) => Promise<SlowPlan>;
  runPlan?: (serial: string, opts: SlowOptions) => Promise<SlowRunReport>;
  diagnose?: (serial: string) => Promise<DiagnoseReport>;
}) {
  const { serial, connected, packages } = props;
  const load = props.loadPlan ?? api.slowPreview;
  const run = props.runPlan ?? api.slowRun;
  const diag = props.diagnose ?? api.slowDiagnose;

  const [step, setStep] = useState(0);
  const [options, setOptions] = useState<SlowOptions>({
    bootGuard: false, wakeLockGuard: true, foregroundGuard: false, guardApps: [],
    displayScale: 'off', refreshCap60: false, restrictBackgroundData: false,
    wifiScanOff: false, roamingOff: false, locationOff: false, quiet: 'off', renderer: 'keep',
    revertUpdates: [], compileApps: [], maintenance: false,
  });
  const [plan, setPlan] = useState<SlowPlan | null>(null);
  const [report, setReport] = useState<SlowRunReport | null>(null);
  const [diagnose, setDiagnose] = useState<DiagnoseReport | null>(null);
  const [phase, setPhase] = useState<Phase>('plan');
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState('');
  const [reapply, setReapply] = useState(false);

  const set = <K extends keyof SlowOptions>(key: K, value: SlowOptions[K]) => setOptions((o) => ({ ...o, [key]: value }));
  const toggleIn = (key: 'guardApps' | 'revertUpdates' | 'compileApps', id: string) => {
    setOptions((o) => {
      const has = o[key].includes(id);
      return { ...o, [key]: has ? o[key].filter((x) => x !== id) : [...o[key], id] };
    });
  };

  const refresh = useCallback(async () => {
    if (!connected || !serial) { setPlan(null); return; }
    try { setError(null); setPlan(await load(serial, options)); }
    catch (e) { setError(String(e)); setPlan(null); }
  }, [connected, serial, load, options]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    (async () => {
      try { const p = await api.getPrefs(); setReapply(Boolean(p.reapplyRenderer)); } catch { /* ignore */ }
    })();
  }, []);

  const setReapplyPref = async (on: boolean) => {
    setReapply(on);
    try { await api.setReapply(on && options.renderer !== 'keep' ? options.renderer : null); }
    catch (e) { setError(String(e)); }
  };

  const runDiagnose = async () => {
    try { setError(null); setDiagnose(await diag(serial)); }
    catch (e) { setError(String(e)); setDiagnose(null); }
  };

  const apply = async () => {
    setPhase('running');
    try { setReport(await run(serial, options)); setPhase('done'); await refresh(); }
    catch (e) { setError(String(e)); setPhase('confirm'); }
  };

  const userApps = useMemo(
    () => packages.filter((p) => p.user && !p.disabled).sort((a, b) => a.name.localeCompare(b.name)),
    [packages],
  );
  const systemApps = useMemo(
    () => packages.filter((p) => p.system && !p.disabled).sort((a, b) => a.name.localeCompare(b.name)),
    [packages],
  );
  const filtered = userApps.filter((p) => !pick || `${p.name} ${p.packageName}`.toLowerCase().includes(pick.toLowerCase()));
  const systemFiltered = systemApps.filter((p) => !pick || `${p.name} ${p.packageName}`.toLowerCase().includes(pick.toLowerCase()));

  if (!connected) {
    return (
      <div className="stage">
        <div className="scroll">
          <div className="card">
            <h1 style={{ fontSize: 38 }}>Slow Phone</h1>
            <p className="mut">Connect a phone first. Everything here changes that phone, so there is nothing to plan without one.</p>
          </div>
        </div>
      </div>
    );
  }

  const check = (testId: string, label: string, hint: string, key: keyof SlowOptions, danger?: boolean) => {
    const t = trade(key as string);
    return (
      <label key={testId} className="grow">
        <input type="checkbox" checked={Boolean(options[key])} onChange={(e) => set(key, e.target.checked as never)} aria-label={label} />
        <span style={{ minWidth: 0 }}>
          <span className="gname">{label}</span>
          {hint && <span className="mut gid">{hint}</span>}
          <span className={danger || t.danger ? 'trade bad' : 'trade'}>{t.gain} <span className="mut">· Costs: {t.loss}</span></span>
        </span>
      </label>
    );
  };

  const steps: { title: string; body: React.ReactNode }[] = [
    {
      title: 'What is actually eating the phone?',
      body: (
        <>
          <p className="mut" style={{ fontSize: 12.5 }}>
            Read-only. Nothing changes. Wake locks are the usual reason an old phone is slow and hot; storage tells you where the space went.
          </p>
          <div className="wrap">
            <button className="btn" onClick={runDiagnose}>Run diagnosis</button>
            {diagnose && <span className="mut" style={{ fontSize: 11.5 }}>Read from the phone just now.</span>}
          </div>
          {diagnose && (
            <>
              <h2 style={{ fontSize: 15, marginTop: 8 }}>Storage</h2>
              {diagnose.storage.length === 0 && <p className="mut" style={{ fontSize: 12 }}>Storage breakdown could not be read on this phone.</p>}
              {diagnose.storage.map((s) => (
                <div key={s.label} className="kv"><span className="mut">{s.label}</span><span className="mono">{gb(s.bytes)}</span></div>
              ))}
              <h2 style={{ fontSize: 15, marginTop: 8 }}>Holding the CPU awake</h2>
              {diagnose.wakeLocks.length === 0 && <p className="mut" style={{ fontSize: 12 }}>No wake-lock data available. Android versions differ here.</p>}
              {diagnose.wakeLocks.map((w) => (
                <div key={w.name} className="kv"><span className="mono" style={{ fontSize: 11 }}>{w.name}</span><span className="mono">{dur(w.ms)}</span></div>
              ))}
            </>
          )}
        </>
      ),
    },
    {
      title: 'Background activity',
      body: (
        <>
          {check('wake', 'Stop apps holding the CPU awake', `${options.guardApps.length} app(s) selected`, 'wakeLockGuard')}
          {check('boot', 'Stop apps starting at boot', '', 'bootGuard')}
          {check('fg', 'Stop apps starting foreground services', '', 'foregroundGuard')}

          <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
            <h2 style={{ fontSize: 15 }}>Applies to</h2>
            <span className="mut" style={{ fontSize: 11.5 }}>{options.guardApps.length} selected</span>
          </div>
          <input className="in" placeholder="Search apps you installed" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Search apps" />
          <div className="glist">
            {filtered.slice(0, 60).map((p) => (
              <label key={p.id} className="grow">
                <input
                  type="checkbox"
                  checked={options.guardApps.includes(p.packageName)}
                  onChange={() => toggleIn('guardApps', p.packageName)}
                  aria-label={`Guard ${p.name}`}
                />
                <span style={{ minWidth: 0 }}>
                  <span className="gname">{p.name}</span>
                  <span className="mono mut gid">{p.packageName}</span>
                </span>
              </label>
            ))}
            {filtered.length === 0 && <p className="mut" style={{ fontSize: 12 }}>No apps you installed match that.</p>}
          </div>
          <p className="mut" style={{ fontSize: 11.5 }}>Only apps you installed are listed. System apps and essentials are never offered here.</p>
        </>
      ),
    },
    {
      title: 'Screen',
      body: (
        <>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="mut" style={{ fontSize: 12, width: 90 }}>Resolution</span>
            {(['off', 'small', 'smaller'] as const).map((v) => (
              <button key={v} className={options.displayScale === v ? 'chip on' : 'chip'} onClick={() => set('displayScale', v)}>
                {v === 'off' ? 'Native' : v === 'small' ? '85%' : '75%'}
              </button>
            ))}
          </div>
          <p className="trade">{trade('displayScale').gain} <span className="mut">· Costs: {trade('displayScale').loss}</span></p>
          {check('refresh', 'Cap the screen at 60 Hz', '', 'refreshCap60')}
        </>
      ),
    },
    {
      title: 'Graphics renderer',
      body: (
        <>
          <p className="mut" style={{ fontSize: 12.5 }}>
            Android draws the interface through one of these backends. Which one runs cooler depends on the
            phone — people switch between them after a restart and report less heat on one chip, glitches on another.
          </p>

          <div className="kv">
            <span className="mut">Now, from settings</span>
            <span className="mono">{diagnose?.renderer.setting ?? 'not set (phone default)'}</span>
          </div>
          <div className="kv">
            <span className="mut">Now, live property</span>
            <span className="mono">{diagnose?.renderer.prop ?? 'empty'}</span>
          </div>
          <div className="wrap">
            <button className="btn" onClick={runDiagnose}>Read current</button>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <span className="mut" style={{ fontSize: 12, width: 90 }}>Renderer</span>
            {(['keep', 'skiagl', 'skiavk', 'angle'] as const).map((v) => (
              <button key={v} className={options.renderer === v ? 'chip on' : 'chip'} onClick={() => set('renderer', v)}>
                {v === 'keep' ? 'Leave alone' : v === 'skiagl' ? 'Skia GL' : v === 'skiavk' ? 'Skia Vulkan' : 'ANGLE'}
              </button>
            ))}
          </div>
          <p className="trade">
            {trade('renderer').gain} <span className="mut">· Costs: {trade('renderer').loss}</span>
          </p>
          <label className="grow" style={{ marginTop: 6, opacity: options.renderer === 'keep' ? 0.55 : 1 }}>
            <input
              type="checkbox"
              disabled={options.renderer === 'keep'}
              checked={reapply}
              onChange={(e) => void setReapplyPref(e.target.checked)}
              aria-label="Re-apply when this phone connects"
            />
            <span>
              <span className="gname">Re-apply when this phone connects</span>
              <span className="mut gid" style={{ display: 'block', fontSize: 11.5 }}>
                The change lasts until the phone restarts. With this on, the app re-sends it each time you plug in.
              </span>
            </span>
          </label>

          <p className="note" style={{ fontSize: 12 }}>
            <b>If something goes wrong, restart the phone.</b> This setting is applied at runtime and a restart puts the
            renderer back to the phone's default. Rewind can also remove it without a restart.
          </p>
        </>
      ),
    },
    {
      title: 'Network and battery',
      body: (
        <>
          {check('data', 'Restrict background data', '', 'restrictBackgroundData')}
          {check('wifi', 'Turn off Wi-Fi scanning in the background', '', 'wifiScanOff')}
          {check('roam', 'Turn off mobile data while roaming', '', 'roamingOff')}
          {check('loc', 'Turn device location off', '', 'locationOff', true)}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
            <span className="mut" style={{ fontSize: 12, width: 90 }}>Quiet</span>
            {(['off', 'alarms', 'total'] as const).map((v) => (
              <button key={v} className={options.quiet === v ? 'chip on' : 'chip'} onClick={() => set('quiet', v)}>
                {v === 'off' ? 'Normal' : v === 'alarms' ? 'Alarms only' : 'Total silence'}
              </button>
            ))}
          </div>
          <p className="trade">{trade('quiet').gain} <span className="mut">· Costs: {trade('quiet').loss}</span></p>
        </>
      ),
    },
    {
      title: 'Storage and app speed',
      body: (
        <>
          <h2 style={{ fontSize: 15 }}>Roll back system app updates</h2>
          <p className="mut" style={{ fontSize: 12 }}>{trade('revertUpdates').gain} Costs: {trade('revertUpdates').loss}</p>
          <div className="glist">
            {systemFiltered.slice(0, 40).map((p) => (
              <label key={p.id} className="grow">
                <input type="checkbox" checked={options.revertUpdates.includes(p.packageName)} onChange={() => toggleIn('revertUpdates', p.packageName)} aria-label={`Revert ${p.name}`} />
                <span style={{ minWidth: 0 }}>
                  <span className="gname">{p.name}</span>
                  <span className="mono mut gid">{p.packageName}</span>
                </span>
              </label>
            ))}
          </div>

          <h2 style={{ fontSize: 15, marginTop: 8 }}>Pre-compile apps you use</h2>
          <p className="mut" style={{ fontSize: 12 }}>{trade('compileApps').gain} Costs: {trade('compileApps').loss}</p>
          <div className="glist">
            {filtered.slice(0, 40).map((p) => (
              <label key={p.id} className="grow">
                <input type="checkbox" checked={options.compileApps.includes(p.packageName)} onChange={() => toggleIn('compileApps', p.packageName)} aria-label={`Compile ${p.name}`} />
                <span style={{ minWidth: 0 }}>
                  <span className="gname">{p.name}</span>
                  <span className="mono mut gid">{p.packageName}</span>
                </span>
              </label>
            ))}
          </div>

          {check('maint', 'Trim caches, close background, run the dexopt job', '', 'maintenance')}
        </>
      ),
    },
  ];

  const isLast = step === steps.length - 1;

  return (
    <div className="stage">
      <div className="scroll">
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h1 style={{ fontSize: 34 }}>Slow Phone</h1>
            <span className="mut mono" style={{ fontSize: 11 }}>Step {step + 1} of {steps.length} · {STEPS[step]}</span>
          </div>
          <div className="steps" aria-hidden="true">
            {steps.map((_, i) => <span key={i} className={i <= step ? 'step on' : 'step'}></span>)}
          </div>
          <h2 style={{ fontSize: 18, marginTop: 4 }}>{steps[step].title}</h2>
          {steps[step].body}

          {error && <p className="note expert" style={{ fontSize: 12 }}>{error}</p>}

          <div className="wrap" style={{ marginTop: 10 }}>
            <button className="btn" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>Back</button>
            {!isLast && <button className="btn" onClick={() => setStep(Math.min(steps.length - 1, step + 1))}>Next</button>}
            {isLast && phase === 'plan' && (
              <button className="btn pri" onClick={() => setPhase('confirm')} disabled={!plan || isSlowPlanEmpty(plan)}>Apply changes</button>
            )}
            {isLast && <span className="mut" style={{ fontSize: 11.5 }}>Nothing changes until you confirm.</span>}
          </div>
        </div>

        {phase === 'confirm' && plan && (
          <div className="card">
            <h2>This changes the phone now</h2>
            <div className="kv"><span className="mut">Background guards</span><span>{plan.appOps.length} changes on {options.guardApps.length} apps</span></div>
            <div className="kv"><span className="mut">Settings</span><span>{plan.settings.length}{plan.renderer ? ' + renderer' : ''}</span></div>
            <div className="kv"><span className="mut">Display</span><span>{plan.displayScaleFactor ? `${Math.round(plan.displayScaleFactor * 100)}%` : 'unchanged'}</span></div>
            <div className="kv"><span className="mut">Apps</span><span>{plan.revertUpdates.length + plan.compileApps.length}</span></div>
            <p className="mut" style={{ fontSize: 12 }}>A snapshot is written first. Rewind can undo every change here, including the display size.</p>
            <div className="wrap">
              <button className="btn pri" onClick={apply}>Yes, apply to this phone</button>
              <button className="btn" onClick={() => setPhase('plan')}>Cancel</button>
            </div>
          </div>
        )}

        {phase === 'running' && <div className="card"><p className="mut">Working… keep the phone connected. Pre-compiling can take minutes.</p></div>}

        {phase === 'done' && report && (
          <div className="card">
            <h2>Done</h2>
            <div className="kv"><span className="mut">Background changes</span><span>{report.counts.appOps}</span></div>
            <div className="kv"><span className="mut">Settings</span><span>{report.counts.settings}</span></div>
            <div className="kv"><span className="mut">App changes</span><span>{report.counts.apps}</span></div>
            <div className="kv"><span className="mut">Other commands</span><span>{report.counts.commands}</span></div>
            <div className="kv"><span className="mut">Snapshot</span><span className="mono">{report.backupId || 'not saved'}</span></div>
            {report.failed > 0
              ? <p className="note caution" style={{ fontSize: 12 }}>{report.failed} change{report.failed === 1 ? '' : 's'} failed. The action log shows which.</p>
              : <p className="note safe" style={{ fontSize: 12 }}>Every change was applied.</p>}
            {report.skipped.length > 0 && (
              <p className="mut" style={{ fontSize: 11.5 }}>Skipped: {report.skipped.map((s) => `${s.packageName} (${s.reason})`).join(', ')}</p>
            )}
            <button className="btn" onClick={() => { setPhase('plan'); setReport(null); setStep(0); }}>Start over</button>
          </div>
        )}
      </div>
    </div>
  );
}
