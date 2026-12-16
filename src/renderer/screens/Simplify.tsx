import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  api,
  type GrandmaLevel,
  type GrandmaOptions,
  type GrandmaPlan,
  type GrandmaRunReport,
  type PlanRow,
} from '../ui/api';

const STEPS = ['Level', 'Apps', 'Privacy', 'Screen', 'Review'] as const;

const LEVELS: { key: GrandmaLevel; label: string; blurb: string }[] = [
  { key: 'gentle', label: 'Gentle', blurb: 'Only apps an independent list calls safe to remove.' },
  { key: 'standard', label: 'Standard', blurb: 'Also disables the ones it calls “may affect something”.' },
  { key: 'aggressive', label: 'Aggressive', blurb: 'Also disables “expert” apps. Still never touches essentials.' },
];

type Phase = 'plan' | 'confirm' | 'running' | 'done';

export function Simplify(props: {
  serial: string;
  connected: boolean;
  loadPlan?: (serial: string, opts: GrandmaOptions) => Promise<GrandmaPlan>;
  runPlan?: (serial: string, opts: GrandmaOptions) => Promise<GrandmaRunReport>;
}) {
  const { serial, connected } = props;
  const load = props.loadPlan ?? api.grandmaPreview;
  const run = props.runPlan ?? api.grandmaRun;

  const [step, setStep] = useState(0);
  const [level, setLevel] = useState<GrandmaLevel>('standard');
  const [removePlay, setRemovePlay] = useState(false);
  const [privacy, setPrivacy] = useState({ background: false, strictPermissions: false, blockInstalls: true, privateDns: true, adbOff: true });
  const [setup, setSetup] = useState<{ fontScale: 1 | 1.15 | 1.3; animations: 'default' | 'half' | 'off'; screenTimeoutMs: number }>({
    fontScale: 1.15, animations: 'half', screenTimeoutMs: 60000,
  });
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [plan, setPlan] = useState<GrandmaPlan | null>(null);
  const [phase, setPhase] = useState<Phase>('plan');
  const [report, setReport] = useState<GrandmaRunReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showProtected, setShowProtected] = useState(false);

  const options: GrandmaOptions = useMemo(() => ({
    level,
    removePlay,
    unticked: [...unticked],
    notifyApps: [],
    permissionApps: [],
    privacy,
    setup,
  }), [level, removePlay, unticked, privacy, setup]);

  const refresh = useCallback(async () => {
    if (!connected || !serial) { setPlan(null); return; }
    try {
      setError(null);
      setPlan(await load(serial, options));
    } catch (e) {
      setError(String(e));
      setPlan(null);
    }
  }, [connected, serial, load, options]);

  useEffect(() => { void refresh(); }, [refresh]);

  const visibleRemovals = plan ? plan.removals.filter((r) => !unticked.has(r.packageName)) : [];
  const visibleDisables = plan ? plan.disables.filter((r) => !unticked.has(r.packageName)) : [];

  const toggle = (pkg: string) => {
    setUnticked((prev) => {
      const next = new Set(prev);
      next.has(pkg) ? next.delete(pkg) : next.add(pkg);
      return next;
    });
  };

  const startRun = async () => {
    setPhase('running');
    setError(null);
    try {
      const res = await run(serial, options);
      setReport(res);
      setPhase('done');
      await refresh();
    } catch (e) {
      setError(String(e));
      setPhase('confirm');
    }
  };

  if (!connected) {
    return (
      <div className="stage">
        <div className="scroll">
          <div className="card">
            <h1 style={{ fontSize: 38 }}>Grandma Mode</h1>
            <p className="mut">Connect a phone first. This mode plans changes on one specific phone and refuses to guess.</p>
          </div>
        </div>
      </div>
    );
  }

  const rowList = (rows: PlanRow[], kind: 'remove' | 'disable') => (
    <div className="glist">
      {rows.map((r) => (
        <label key={r.packageName} className="grow">
          <input type="checkbox" checked={!unticked.has(r.packageName)} onChange={() => toggle(r.packageName)} aria-label={`${kind === 'remove' ? 'Remove' : 'Disable'} ${r.name}`} />
          <span style={{ minWidth: 0 }}>
            <span className="gname">{r.name}</span>
            <span className="mono mut gid">{r.packageName}</span>
          </span>
          <span className={`risk k-${r.risk}`}>{r.risk}</span>
        </label>
      ))}
    </div>
  );

  const steps: { title: string; body: React.ReactNode }[] = [
    {
      title: 'How much should go?',
      body: (
        <>
          <div className="wrap">
            {LEVELS.map((l) => (
              <button key={l.key} className={level === l.key ? 'chip on' : 'chip'} aria-pressed={level === l.key} onClick={() => setLevel(l.key)}>
                {l.label}
              </button>
            ))}
          </div>
          <p className="mut" style={{ fontSize: 12.5 }}>{LEVELS.find((l) => l.key === level)!.blurb}</p>

          <label className="grow" style={{ marginTop: 8, opacity: level === 'aggressive' ? 1 : 0.55 }}>
            <input
              type="checkbox"
              disabled={level !== 'aggressive'}
              checked={removePlay}
              onChange={(e) => setRemovePlay(e.target.checked)}
              aria-label="Remove Google Play services"
            />
            <span>
              <span className="gname">Remove Google Play services</span>
              <span className="mut gid" style={{ display: 'block', fontSize: 11.5 }}>Aggressive only. Play, GMS and GSF are disabled, never uninstalled — turn them back on in Settings.</span>
            </span>
          </label>
          {removePlay && (
            <p className="note expert" style={{ fontSize: 12 }}>
              The phone stops receiving app updates and push mail, and some banking apps refuse to launch without Play services.
            </p>
          )}
        </>
      ),
    },
    {
      title: 'What will change',
      body: (
        <>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2>Remove</h2>
            <span className="mut" style={{ fontSize: 12 }}>{visibleRemovals.length} app{visibleRemovals.length === 1 ? '' : 's'}</span>
          </div>
          {plan ? (visibleRemovals.length ? rowList(visibleRemovals, 'remove') : <p className="mut" style={{ fontSize: 12 }}>Nothing to remove at this level.</p>) : <p className="mut" style={{ fontSize: 12 }}>Reading the phone…</p>}
          <p className="mut" style={{ fontSize: 11.5 }}>Untick anything she uses. Nothing unticked is touched.</p>

          <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
            <h2>Disable</h2>
            <span className="mut" style={{ fontSize: 12 }}>{visibleDisables.length} service{visibleDisables.length === 1 ? '' : 's'}</span>
          </div>
          {plan && (visibleDisables.length ? rowList(visibleDisables, 'disable') : <p className="mut" style={{ fontSize: 12 }}>Nothing to disable at this level.</p>)}

          <button className="ghead" style={{ marginTop: 12 }} onClick={() => setShowProtected(!showProtected)} aria-expanded={showProtected}>
            Kept no matter what <span className="mut">{plan?.protected.length ?? 0} packages</span>
          </button>
          {showProtected && (
            <div className="glist">
              {(plan?.protected ?? []).map((p) => <div key={p} className="mono gid">{p}</div>)}
            </div>
          )}
          {plan && plan.skipped.length > 0 && (
            <>
              <div className="mut" style={{ fontSize: 11, letterSpacing: '.08em', marginTop: 10 }}>NOT TOUCHED</div>
              {plan.skipped.map((s) => (
                <div key={s.packageName} className="mono" style={{ fontSize: 11 }}>
                  {s.packageName} <span className="mut">· {s.reason}</span>
                </div>
              ))}
            </>
          )}
        </>
      ),
    },
    {
      title: 'Privacy guard',
      body: (
        <>
          <p className="mut" style={{ fontSize: 12.5 }}>Each of these changes real settings on the phone. All are undone by restoring the snapshot.</p>
          {([
            ['background', 'Stop background work', 'Apps that are not marked as must-notify stop running in the background.'],
            ['strictPermissions', 'Deny camera, location, mic, contacts, SMS', 'Applied to apps you installed, except ones you keep.'],
            ['blockInstalls', 'Block installing downloaded apps', 'No APK can be installed by anything on the phone.'],
            ['privateDns', 'Filter ad and tracker domains', 'Sets Private DNS to AdGuard. Not a VPN.'],
            ['adbOff', 'Turn off USB debugging when done', 'Restoring from this PC later needs it switched back on.'],
          ] as const).map(([key, label, hint]) => (
            <label key={key} className="grow">
              <input
                type="checkbox"
                checked={privacy[key]}
                aria-label={label}
                onChange={(e) => setPrivacy({ ...privacy, [key]: e.target.checked })}
              />
              <span>
                <span className="gname">{label}</span>
                <span className="mut gid" style={{ display: 'block', fontSize: 11.5 }}>{hint}</span>
              </span>
            </label>
          ))}
        </>
      ),
    },
    {
      title: 'Make it readable',
      body: (
        <>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="mut" style={{ fontSize: 12, width: 90 }}>Text size</span>
            {([1, 1.15, 1.3] as const).map((v) => (
              <button key={v} className={setup.fontScale === v ? 'chip on' : 'chip'} onClick={() => setSetup({ ...setup, fontScale: v })}>
                {v === 1 ? 'Normal' : v === 1.15 ? 'Bigger' : 'Biggest'}
              </button>
            ))}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="mut" style={{ fontSize: 12, width: 90 }}>Animations</span>
            {(['default', 'half', 'off'] as const).map((v) => (
              <button key={v} className={setup.animations === v ? 'chip on' : 'chip'} onClick={() => setSetup({ ...setup, animations: v })}>
                {v === 'default' ? 'Leave' : v === 'half' ? 'Faster-feeling' : 'Off'}
              </button>
            ))}
          </div>

          <div className="mut" style={{ fontSize: 11, letterSpacing: '.08em', marginTop: 8 }}>DO THESE ON THE PHONE YOURSELF</div>
          <ul className="guide" style={{ marginTop: 4 }}>
            <li>Set a screen lock PIN you can tell her.</li>
            <li>Save an emergency contact in Contacts.</li>
            <li>Turn TalkBack on if she needs spoken screens. This app protects it but cannot enable it.</li>
            <li>Sign into Google only if she needs the Play Store.</li>
          </ul>
        </>
      ),
    },
    {
      title: 'Check, then run',
      body: (
        <>
          <div className="kv"><span className="mut">Level</span><span>{LEVELS.find((l) => l.key === level)!.label}</span></div>
          <div className="kv"><span className="mut">Remove</span><span>{visibleRemovals.length} apps</span></div>
          <div className="kv"><span className="mut">Disable</span><span>{visibleDisables.length} services</span></div>
          <div className="kv"><span className="mut">Privacy changes</span><span>{plan?.privacy.length ?? 0}</span></div>
          <div className="kv"><span className="mut">Settings</span><span>{plan?.setup.length ?? 0}</span></div>
          <div className="kv"><span className="mut">Play services</span><span>{removePlay ? 'disabled' : 'kept'}</span></div>
          <p className="mut" style={{ fontSize: 12 }}>
            A snapshot is saved first. Afterwards the phone, messages, home screen and keyboard are checked and put back if anything went missing.
          </p>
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
            <h1 style={{ fontSize: 34 }}>Grandma Mode</h1>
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
            {!isLast && <button className="btn pri" onClick={() => setStep(Math.min(steps.length - 1, step + 1))}>Next</button>}
            {isLast && phase === 'plan' && (
              <button className="btn pri" onClick={() => setPhase('confirm')} disabled={!plan}>Run simplify</button>
            )}
            {isLast && <span className="mut" style={{ fontSize: 11.5 }}>Nothing changes until you confirm.</span>}
          </div>
        </div>

        {phase === 'confirm' && (
          <div className="card">
            <h2>This changes the phone now</h2>
            <p className="mut" style={{ fontSize: 12.5 }}>
              {visibleRemovals.length} removed, {visibleDisables.length} disabled, {plan?.privacy.length ?? 0} privacy changes,
              {' '}{plan?.setup.length ?? 0} settings. A snapshot is written first, and the phone is checked afterwards.
            </p>
            <div className="wrap">
              <button className="btn pri" onClick={startRun}>Yes, simplify this phone</button>
              <button className="btn" onClick={() => setPhase('plan')}>Cancel</button>
            </div>
          </div>
        )}

        {phase === 'running' && <div className="card"><p className="mut">Working… keep the phone connected.</p></div>}

        {phase === 'done' && report && (
          <div className="card">
            <h2>Done</h2>
            <div className="kv"><span className="mut">Removed</span><span>{report.counts.removed}</span></div>
            <div className="kv"><span className="mut">Disabled</span><span>{report.counts.disabled}</span></div>
            <div className="kv"><span className="mut">Privacy changes</span><span>{report.counts.appOps}</span></div>
            <div className="kv"><span className="mut">Settings</span><span>{report.counts.settings}</span></div>
            <div className="kv"><span className="mut">Snapshot</span><span className="mono">{report.backupId || 'not saved'}</span></div>
            {report.failed > 0 && <p className="note caution" style={{ fontSize: 12 }}>{report.failed} change{report.failed === 1 ? '' : 's'} failed. See the action log.</p>}
            {report.verify.healed.length > 0 ? (
              <p className="note expert" style={{ fontSize: 12 }}>
                Put back automatically because they went missing: {report.verify.healed.join(', ')}.
                Keep the phone connected until it finishes.
              </p>
            ) : (
              <p className="note safe" style={{ fontSize: 12 }}>Phone, Messages, home screen and keyboard all still present.</p>
            )}
            {report.verify.missing.length > report.verify.healed.length && (
              <p className="note expert" style={{ fontSize: 12 }}>
                Could not put back: {report.verify.missing.filter((m) => !report.verify.healed.includes(m)).join(', ')}. Restore the snapshot from Rewind.
              </p>
            )}
            <button className="btn" onClick={() => { setPhase('plan'); setReport(null); setStep(0); }}>Start over</button>
          </div>
        )}
      </div>
    </div>
  );
}
