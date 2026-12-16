import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, onDevicesChanged, type Device, type DeviceInfo, type PackageInfo, type AppInfo, type DbInfo, type DataInfo, type LogEntry, type UadUpdateResult, type DeviceMetrics } from './ui/api';
import { Icon } from './ui/icons';
import logo from './ui/logo.png';
import { Connect } from './screens/Connect';
import { Pulse } from './screens/Pulse';
import { MapScreen } from './screens/Map';
import { Plan } from './screens/Plan';
import { Tune } from './screens/Tune';
import { Rewind } from './screens/Rewind';
import { About } from './screens/About';
import { Simplify } from './screens/Simplify';
import { SlowPhone } from './screens/SlowPhone';
import { Analyse } from './screens/Analyse';
import { Modal } from './ui/Modal';

type Screen = 'connect' | 'pulse' | 'map' | 'plan' | 'tune' | 'rewind' | 'simplify' | 'slow' | 'analyse';

function devColor(connected: boolean, state: string): string {
  if (connected) return 'var(--safe)';
  if (state === 'unauthorized') return 'var(--caution)';
  if (state === 'offline') return 'var(--expert)';
  return 'var(--acc)';
}

const THEME_KEY = 'po-theme';

function readTheme(): 'light' | 'dark' {
  try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(readTheme);
  const [screen, setScreen] = useState<Screen>('connect');
  const [sheet, setSheet] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const [device, setDevice] = useState<Device | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const serialRef = useRef('');
  const [info, setInfo] = useState<DeviceInfo | null>(null);
  const [packages, setPackages] = useState<PackageInfo[]>([]);
  const [metrics, setMetrics] = useState<DeviceMetrics | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [dbInfo, setDbInfo] = useState<DbInfo | null>(null);
  const [dataInfo, setDataInfo] = useState<DataInfo | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [uadResult, setUadResult] = useState<UadUpdateResult | null>(null);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [features, setFeatures] = useState<Set<string>>(new Set());
  const [planMode, setPlanMode] = useState<'remove' | 'disable'>('remove');

  const connected = !!device && device.state === 'connected';
  const state = device?.state ?? 'none';
  const serial = device?.serial ?? '';

  const refreshLogs = useCallback(async () => {
    try { setLogs(await api.logsRead()); } catch { /* ignore */ }
  }, []);

  const refreshData = useCallback(async () => {
    try { setDataInfo(await api.dataInfo()); } catch { /* ignore */ }
  }, []);

  /** Re-read only the live device numbers (used after RAM/cache actions). */
  const refreshMetrics = useCallback(async () => {
    const s = serialRef.current;
    if (!s) { setMetrics(null); return; }
    try { setMetrics(await api.deviceMetrics(s)); } catch { setMetrics(null); }
  }, []);

  /** Rescan. Keeps the phone the user picked; falls back to the first connected one. */
  const loadDevice = useCallback(async (want?: string) => {
    const devs = await api.listDevices();
    setDevices(devs);
    const wanted = want ?? serialRef.current;
    const d =
      devs.find((x) => x.serial === wanted) ??
      devs.find((x) => x.state === 'connected') ??
      devs[0] ??
      null;
    serialRef.current = d?.serial ?? '';
    setDevice(d);
    if (d && d.state === 'connected') {
      setInfo(await api.deviceInfo(d.serial));
      setPackages(await api.devicePackages(d.serial));
      try { setMetrics(await api.deviceMetrics(d.serial)); } catch { setMetrics(null); }
    } else {
      setInfo(null);
      setPackages([]);
      setMetrics(null);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setAppInfo(await api.appInfo());
        setDbInfo(await api.dbInfo());
        await loadDevice();
        await refreshLogs();
        await refreshData();
      } catch (e) { console.error(e); }
    })();
  }, [loadDevice, refreshLogs, refreshData]);

  // Main process watches the device list; reload when a phone appears or leaves.
  useEffect(() => onDevicesChanged(() => { void loadDevice(); }), [loadDevice]);

  const go = (s: Screen) => { setScreen(s); setSheet(false); };
  const toggle = (pkg: string) => {
    setSelected((prev) => { const n = new Set(prev); n.has(pkg) ? n.delete(pkg) : n.add(pkg); return n; });
  };
  const addToPlan = (pkgs: string[]) => {
    setSelected((prev) => { const n = new Set(prev); for (const p of pkgs) n.add(p); return n; });
  };
  const review = (mode: 'remove' | 'disable') => { setPlanMode(mode); go('plan'); };

  const flip = () => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(THEME_KEY, next); } catch { /* private mode */ }
      return next;
    });
  };

  return (
    <div className={theme === 'dark' ? 'po dark' : 'po'}>
      <TopBar
        screen={screen}
        go={go}
        connected={connected}
        state={state}
        model={info?.model}
        theme={theme}
        flip={flip}
        openAbout={() => setAboutOpen(true)}
        aboutOpen={aboutOpen}
        openDevice={() => (connected ? setSheet(!sheet) : go('connect'))}
      />

      {!connected && screen !== 'connect' && (
        <div className="note expert row" style={{ margin: '0 20px 12px', justifyContent: 'space-between' }}>
          <span>Phone disconnected. You can look around, but nothing can run.</span>
          <button className="chip" onClick={() => go('connect')}>Reconnect</button>
        </div>
      )}

      {screen !== 'connect' && (
        <div className="warn-banner">
          <b>Use at your own risk.</b> Removing system apps can break your phone. You are responsible for any changes you make.
          A snapshot is saved before every change so you can undo it from Rewind.
        </div>
      )}

      {sheet && (
        <Sheet
          appInfo={appInfo} dbInfo={dbInfo} logs={logs}
          close={() => setSheet(false)}
          goConnect={() => go('connect')}
          onImport={async (json) => { setDbInfo(await api.importExternal(json)); }}
          onClearLog={async () => { await api.clearLog(); await refreshLogs(); await refreshData(); }}
          onCheckUad={async () => {
            const res = await api.uadCheck(packages.map((p) => p.packageName));
            setUadResult(res);
            setDbInfo(await api.dbInfo());
            return res;
          }}
          onRollback={async () => { setDbInfo(await api.uadRollback()); setUadResult(null); }}
          onImportUad={async (json) => { const res = await api.uadImportFile(json); setUadResult(res); setDbInfo(await api.dbInfo()); return res; }}
        />
      )}

      {aboutOpen && (
        <About appVersion={dataInfo?.appVersion} mock={appInfo?.mock ?? false} onClose={() => setAboutOpen(false)} />
      )}

      {screen === 'connect' && (
        <Connect
          connected={connected}
          state={state}
          serial={serial}
          devices={devices}
          onSelect={(s) => { void loadDevice(s); }}
          onConnect={loadDevice}
        />
      )}

      {screen === 'pulse' && (
        <Pulse connected={connected} info={info} packages={packages} metrics={metrics} mock={appInfo?.mock ?? false} onPlan={() => go('map')} onMap={() => go('map')} />
      )}

      {screen === 'map' && (
        <MapScreen
          packages={packages} selected={selected} features={features}
          toggle={toggle} addToPlan={addToPlan} setFeatures={setFeatures}
          onReview={review} connected={connected}
        />
      )}

      {screen === 'plan' && (
        <Plan
          serial={serial} connected={connected} packages={packages}
          selected={selected} features={features} mode={planMode}
          onBack={() => go('map')}
          onDone={async () => { await loadDevice(); await refreshLogs(); await refreshData(); }}
          onRewind={() => go('rewind')}
        />
      )}

      {screen === 'tune' && (
        <Tune
          serial={serial}
          connected={connected}
          packages={packages}
          metrics={metrics}
          onAction={async () => { await refreshLogs(); await refreshData(); }}
          onRefreshMetrics={refreshMetrics}
        />
      )}

      {screen === 'rewind' && <Rewind serial={serial} connected={connected} onRestore={async () => { await loadDevice(); await refreshLogs(); await refreshData(); }} />}

      {screen === 'simplify' && <Simplify serial={serial} connected={connected} />}

      {screen === 'slow' && <SlowPhone serial={serial} connected={connected} packages={packages} />}

      {screen === 'analyse' && <Analyse serial={serial} connected={connected} />}

      <StatusBar
        connected={connected}
        state={state}
        serial={serial}
        mock={appInfo?.mock ?? false}
        db={dbInfo}
        data={dataInfo}
        logCount={logs.length}
      />
    </div>
  );
}

/** Always-visible, monospace truth about the app: adb, the device, the package
 *  database and the last backup. Nothing here is decorative. */
function StatusBar(props: {
  connected: boolean; state: string; serial: string; mock: boolean;
  db: DbInfo | null; data: DataInfo | null; logCount: number;
}) {
  const { connected, state, serial, mock, db, data, logCount } = props;
  const dot = mock ? 'var(--acc)' : devColor(connected, state);
  const adbText = mock ? 'mock' : connected ? 'connected' : state === 'none' ? 'no device' : state;
  return (
    <footer className="statusbar" aria-label="Status">
      <span className="sb"><span className="sb-dot" style={{ background: dot }}></span>
        adb <b>{adbText}</b>{mock ? ' · no phone attached' : ''}
      </span>
      {connected && serial && <span className="sb">serial <b>{serial}</b></span>}
      <span className="sb hidexs">db <b>v{db?.version ?? 1}</b> · {db?.entryCount ?? 0} entries</span>
      <span className="sb">backup: <b>{data && data.backupCount > 0 ? `${data.backupCount} saved` : 'none yet'}</b></span>
      <span className="spacer"></span>
      <span className="sb hidexs">{logCount} logged</span>
    </footer>
  );
}

function TopBar(props: {
  screen: Screen; go: (s: Screen) => void; connected: boolean; state: string; model?: string;
  flip: () => void; openDevice: () => void; theme: 'light' | 'dark';
  openAbout: () => void; aboutOpen: boolean;
}) {
  const { screen, go, connected, state, model, flip, openDevice, theme, openAbout, aboutOpen } = props;
  const tab = screen === 'plan' ? 'map' : screen;
  const tabs: [Screen, string][] = [['pulse', 'Pulse'], ['map', 'Map'], ['analyse', 'Analyse'], ['simplify', 'Grandma Mode'], ['slow', 'Slow Phone'], ['tune', 'Tune'], ['rewind', 'Rewind']];
  return (
    <header className="top">
      <div className="row" style={{ gap: 10, minWidth: 0 }}>
        <img src={logo} alt="" aria-hidden="true" draggable={false} className="applogo" width={30} height={30} />
        <button className="pill" onClick={openDevice} aria-label="Device and settings">
          <span className="dot-mini" style={{ background: devColor(connected, state) }}></span>
          <span style={{ fontWeight: 700 }}>{connected ? (model ?? 'Connected') : state === 'none' ? 'No phone' : state}</span>
          {state !== 'none' && (
            <span className="mut hidesm">{connected ? 'connected' : state === 'unauthorized' ? 'waiting for Allow' : state}</span>
          )}
        </button>
      </div>
      <nav className="dock" aria-label="Main">
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? 'tab on' : 'tab'} onClick={() => go(id)}>{label}</button>
        ))}
        <button className="tab tab-about" onClick={openAbout} aria-haspopup="dialog" aria-expanded={aboutOpen}>About</button>
      </nav>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 2 }}>
        <button className="win" onClick={flip} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
          <Icon d={theme === 'dark'
            ? 'M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z'
            : 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'} />
        </button>
        <button className="win" aria-label="Minimize" onClick={() => api.windowMinimize()}>−</button>
        <button className="win" aria-label="Maximize" onClick={() => api.windowMaximize()}>□</button>
        <button className="win" aria-label="Close" onClick={() => api.windowClose()}>✕</button>
      </div>
    </header>
  );
}

function Sheet(props: {
  appInfo: AppInfo | null; dbInfo: DbInfo | null; logs: LogEntry[];
  close: () => void; goConnect: () => void; onImport: (json: string) => Promise<void>; onClearLog: () => Promise<void>;
  onCheckUad: () => Promise<UadUpdateResult>;
  onRollback: () => Promise<void>;
  onImportUad: (json: string) => Promise<UadUpdateResult>;
}) {
  const { appInfo, dbInfo, logs, close, goConnect, onImport, onClearLog, onCheckUad, onRollback, onImportUad } = props;
  const fileRef = useRef<HTMLInputElement | null>(null);
  const uadRef = useRef<HTMLInputElement | null>(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<UadUpdateResult | null>(null);

  const uad = dbInfo?.uad;

  return (
    <Modal onClose={close} label="Device and settings" className="sheet">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Device &amp; settings</h2>
        <button className="win" onClick={close} aria-label="Close panel">✕</button>
      </div>
      <div className="kv"><span className="mut">ADB</span><span className="mono">{appInfo?.mock ? `mock (${appInfo.mockReason})` : 'real'}</span></div>
      <div className="kv"><span className="mut">Local DB</span><span className="mono">v{dbInfo?.version ?? 1}</span></div>
      <div className="kv"><span className="mut">Merged entries</span><span className="mono">{dbInfo?.entryCount ?? 0}</span></div>
      <div className="kv"><span className="mut">App</span><span className="mono">v1.0.0 · {appInfo?.platform ?? 'win32'}</span></div>

      <div style={{ marginTop: 6 }}>
        <h2 style={{ fontSize: 14 }}>Package list (UAD-ng)</h2>
        {uad ? (
          <>
            <div className="kv"><span className="mut">Version</span><span className="mono">{uad.version}</span></div>
            <div className="kv"><span className="mut">Date</span><span className="mono">{uad.date}</span></div>
            <div className="kv"><span className="mut">Entries</span><span className="mono">{uad.entryCount}</span></div>
            <div className="kv"><span className="mut">Source</span><span className="mono" style={{ fontSize: 10.5 }}>{uad.source}</span></div>
            <div className="kv"><span className="mut">License</span><span className="mono">{uad.license}</span></div>
          </>
        ) : (
          <p className="mut" style={{ fontSize: 12 }}>No UAD list loaded.</p>
        )}
        <div className="wrap" style={{ marginTop: 8 }}>
          <button className="chip" disabled={checking} onClick={async () => { setChecking(true); try { setResult(await onCheckUad()); } finally { setChecking(false); } }}>
            {checking ? 'Checking…' : 'Check now'}
          </button>
          <button className="chip" onClick={() => uadRef.current?.click()}>Import file</button>
          <button className="chip" onClick={onRollback}>Rollback</button>
        </div>

        {result && (
          <div className={result.ok ? 'note safe' : 'note expert'} style={{ marginTop: 10, fontSize: 12 }}>
            {result.ok ? (
              <>
                <b>Updated · {result.entryCount} entries</b>
                {result.diff && (
                  <div style={{ marginTop: 4 }}>
                    +{result.diff.added.length} added · −{result.diff.removed.length} removed · {result.diff.changed.length} re-rated
                    {result.onPhone && result.onPhone.length > 0 && (
                      <div style={{ marginTop: 4 }}>
                        <b>Affects apps on this phone:</b>
                        {result.onPhone.slice(0, 6).map((o) => <div key={o.id} className="mono" style={{ fontSize: 11 }}>{o.id} · {o.change}</div>)}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <><b>Not updated.</b> {result.reason}</>
            )}
          </div>
        )}
      </div>

      <p className="mut" style={{ fontSize: 12, marginTop: 6 }}>Backups and logs stay on this PC. The list is downloaded over HTTPS; no device data is sent.</p>
      <div className="wrap">
        <button className="chip" onClick={goConnect}>Connection screen</button>
        <button className="chip" onClick={() => fileRef.current?.click()}>Import plan list</button>
        <button className="chip" onClick={onClearLog}>Clear log</button>
      </div>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) await onImport(await f.text()); e.target.value = ''; }} />
      <input ref={uadRef} type="file" accept=".json,application/json" hidden
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) setResult(await onImportUad(await f.text())); e.target.value = ''; }} />

      <div className="mut" style={{ fontSize: 11, letterSpacing: '.08em', marginTop: 8 }}>RECENT ACTIONS</div>
      {logs.length === 0 && <p className="mut" style={{ fontSize: 12 }}>No actions logged.</p>}
      {logs.slice(0, 8).map((l) => (
        <div key={l.id} className="mono" style={{ fontSize: 11, borderBottom: '1px solid var(--line)', paddingBottom: 4 }}>
          <span className={l.ok ? 'k-safe' : 'k-expert'}>{l.ok ? 'ok' : 'fail'}</span> {l.action} {l.packageName ?? ''}
        </div>
      ))}
    </Modal>
  );
}

export { };
