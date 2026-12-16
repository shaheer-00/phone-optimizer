import { useState } from 'react';
import { api, type Device } from '../ui/api';
import { isValidPairCode, isValidPort, isValidWirelessHost } from '@shared/types';

const STATE_LABEL: Record<string, string> = {
  connected: 'ready',
  unauthorized: 'needs Allow',
  offline: 'not responding',
  bootloader: 'bootloader',
  recovery: 'recovery',
  sideload: 'sideload',
  unknown: 'unknown',
};

type Panel = 'none' | 'wireless' | 'guide';

export function Connect(props: {
  connected: boolean;
  state: string;
  serial: string;
  devices: Device[];
  onSelect: (serial: string) => void;
  onConnect: () => Promise<void>;
}) {
  const { connected, state, serial, devices, onSelect, onConnect } = props;
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>('none');

  const [host, setHost] = useState('');
  const [port, setPort] = useState('5555');
  const [code, setCode] = useState('');
  const [wbusy, setWbusy] = useState<'pair' | 'connect' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // More than one phone attached: the user has to say which one.
  const multi = devices.length > 1;
  const effective = multi && connected ? 'multiple' : state;

  const heading =
    effective === 'multiple' ? 'Which phone?'
      : connected ? 'You are connected'
        : effective === 'unauthorized' ? 'Tap Allow on your phone'
          : effective === 'offline' ? 'Your phone went quiet'
            : 'Plug in your phone';

  const text =
    effective === 'multiple' ? 'More than one device is attached. Pick the one you want to work on.'
      : connected ? `${serial}. You can explore and plan changes.`
        : effective === 'unauthorized' ? 'The phone is here but has not trusted this computer yet.'
          : effective === 'offline' ? 'It is visible but not responding. Replug the cable.'
            : 'Waiting for a device on USB. Nothing on the phone changes during setup.';

  const color = connected ? 'var(--safe)' : effective === 'unauthorized' || effective === 'multiple' ? 'var(--caution)' : effective === 'offline' ? 'var(--expert)' : 'var(--acc)';
  const unauth = effective === 'unauthorized';

  const rescan = async () => {
    setBusy(true);
    try { await onConnect(); } finally { setBusy(false); }
  };

  const hostOk = isValidWirelessHost(host.trim());
  const portOk = isValidPort(port.trim());
  const codeOk = isValidPairCode(code.trim());
  const connectReady = hostOk && portOk;
  const pairReady = connectReady && codeOk;

  const doPair = async () => {
    setWbusy('pair');
    setMsg(null);
    try {
      const res = await api.pairWireless(host.trim(), Number(port), code.trim());
      setMsg({ ok: res.ok, text: res.ok ? 'Paired. Now press Connect.' : (res.error || 'Pairing failed.') });
      if (res.ok) setCode('');
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    } finally {
      setWbusy(null);
    }
  };

  const doConnect = async () => {
    setWbusy('connect');
    setMsg(null);
    try {
      const res = await api.connectWireless(host.trim(), Number(port));
      setMsg({ ok: res.ok, text: res.ok ? 'Connected. Looking for the phone…' : (res.error || 'Connection failed.') });
      if (res.ok) await onConnect();
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    } finally {
      setWbusy(null);
    }
  };

  return (
    <div className="stage" style={{ flexDirection: 'column', alignItems: 'center', justifyContent: 'safe center', overflow: 'auto', gap: 18, textAlign: 'center' }}>
      <div style={{ position: 'relative', width: 190, height: 190, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="pulse" style={{ position: 'absolute', inset: 20, borderRadius: '50%', border: `2px solid ${color}` }}></span>
        <svg viewBox="0 0 80 150" width="80" height="150" role="img" aria-label="Phone" style={{ fill: 'var(--card)', stroke: 'var(--ink)', strokeWidth: 1.7 }}>
          <rect x="4" y="4" width="72" height="142" rx="16"></rect>
          <path d="M30 13h20" style={{ strokeLinecap: 'round' }}></path>
        </svg>
      </div>

      <div>
        <h1>{heading}</h1>
        <p className="mut" style={{ marginTop: 8 }}>{text}</p>
      </div>

      {unauth && <p className="note caution" style={{ maxWidth: 560 }}>No prompt? Turn USB debugging off and on, then plug in again.</p>}

      {multi && (
        <div className="wrap" style={{ justifyContent: 'center' }}>
          {devices.map((d) => {
            const chosen = d.serial === serial;
            return (
              <button
                key={d.serial}
                className={chosen ? 'btn pri' : 'btn'}
                aria-pressed={chosen}
                onClick={() => onSelect(d.serial)}
              >
                {d.model || d.serial}
                <span className="mono mut" style={{ marginLeft: 6 }}>[{d.serial}]</span>
                <span className="mut" style={{ marginLeft: 6 }}>{STATE_LABEL[d.state] ?? d.state}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="wrap" style={{ justifyContent: 'center' }}>
        {connected && <button className="btn pri">Continue</button>}
        {!connected && <button className="btn pri" onClick={rescan} disabled={busy}>{busy ? 'Scanning...' : 'Rescan'}</button>}
        <button className={'btn' + (panel === 'wireless' ? ' on' : '')} aria-expanded={panel === 'wireless'} onClick={() => setPanel(panel === 'wireless' ? 'none' : 'wireless')}>
          Use wireless debugging
        </button>
        <button className={'btn' + (panel === 'guide' ? ' on' : '')} aria-expanded={panel === 'guide'} onClick={() => setPanel(panel === 'guide' ? 'none' : 'guide')}>
          Setup guide
        </button>
      </div>

      {panel === 'wireless' && (
        <div className="card" style={{ maxWidth: 640, width: '100%', textAlign: 'left' }}>
          <h2>Connect without a cable</h2>
          <p className="mut" style={{ fontSize: 12.5 }}>
            On the phone: Settings → Developer options → <b>Wireless debugging</b> → on.
            Pair with this computer using the code the phone shows. Android 11 or newer.
          </p>

          <div className="wire">
            <label>
              <span className="mut">Host</span>
              <input className="in" placeholder="192.168.1.24" value={host} onChange={(e) => setHost(e.target.value)} spellCheck={false} autoComplete="off" />
            </label>
            <label>
              <span className="mut">Port</span>
              <input className="in" placeholder="37105" value={port} onChange={(e) => setPort(e.target.value)} inputMode="numeric" />
            </label>
            <label>
              <span className="mut">Pairing code</span>
              <input className="in" placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} />
            </label>
          </div>

          <div className="wrap">
            <button className="btn pri" onClick={doPair} disabled={!pairReady || wbusy !== null}>
              {wbusy === 'pair' ? 'Pairing…' : 'Pair'}
            </button>
            <button className="btn" onClick={doConnect} disabled={!connectReady || wbusy !== null}>
              {wbusy === 'connect' ? 'Connecting…' : 'Connect'}
            </button>
            {!hostOk && host.trim() !== '' && <span className="mut" style={{ fontSize: 12 }}>Host looks wrong.</span>}
            {!codeOk && code.trim() !== '' && <span className="mut" style={{ fontSize: 12 }}>Code is 6 digits.</span>}
          </div>

          {msg && (
            <p className={msg.ok ? 'note safe' : 'note expert'} role="status">{msg.text}</p>
          )}
          <p className="mut" style={{ fontSize: 11.5 }}>
            Pair once per computer. After that, only Connect is needed — the port changes when the phone restarts, so read it off the wireless screen again.
          </p>
        </div>
      )}

      {panel === 'guide' && (
        <div className="card" style={{ maxWidth: 640, width: '100%', textAlign: 'left' }}>
          <h2>The full setup, in order</h2>
          <ol className="guide">
            <li><b>Developer options.</b> Settings → About phone → tap <span className="mono">Build number</span> seven times.</li>
            <li><b>USB debugging.</b> Settings → System → Developer options → USB debugging → on.</li>
            <li><b>Plug in and allow.</b> Unlock the phone, tick “Always allow from this computer”, tap Allow.</li>
            <li><b>No prompt?</b> Revoke USB debugging authorisations, turn debugging off and on, replug. Try another cable — charge-only cables do not carry data.</li>
            <li><b>Phone not detected at all?</b> Install the vendor USB driver: Samsung publishes “Samsung USB Driver for Mobile Phones”, Google and Xiaomi publish theirs too. Windows 11 usually finds it through Windows Update.</li>
            <li><b>No cable?</b> Use <i>Use wireless debugging</i> above — same features, slightly slower.</li>
          </ol>
          <p className="mut" style={{ fontSize: 11.5 }}>
            ADB ships inside this app, so you never install platform-tools yourself. Nothing on the phone changes until you review a plan and confirm it.
          </p>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 16, width: '100%', maxWidth: 900, textAlign: 'left' }}>
        <div className="card"><span className="big mut">1</span><h2>Developer options</h2><p className="mut">About phone, then tap Build number seven times.</p></div>
        <div className="card"><span className="big mut">2</span><h2>USB debugging</h2><p className="mut">Switch it on inside Developer options.</p></div>
        <div className="card"><span className="big mut">3</span><h2>Plug in and Allow</h2><p className="mut">Unlock the phone and accept the prompt.</p></div>
      </div>
    </div>
  );
}
