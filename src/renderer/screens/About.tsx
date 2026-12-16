import { api } from '../ui/api';
import { EXTERNAL_LINKS } from '@shared/externalLinks';
import { Icon } from '../ui/icons';
import { Modal } from '../ui/Modal';
import logo from '../ui/logo.png';

interface LinkRow {
  key: string;
  label: string;
  handle: string;
  url: string;
  hint: string;
  icon: string;
}

const LINKS: LinkRow[] = [
  {
    key: 'github',
    label: 'GitHub',
    handle: 'shaheer-00',
    url: EXTERNAL_LINKS.github,
    hint: 'Source, issues and releases',
    icon: 'M9 19c-4 1-4-2-6-2m12 4v-3.5c0-1 .1-1.4-.5-2 2.8-.3 4.5-1.4 4.5-5a3.9 3.9 0 0 0-1.1-2.7 3.6 3.6 0 0 0-.1-2.7s-1.1-.3-3.5 1.3a12 12 0 0 0-6.2 0C5.7 6.8 4.6 7.1 4.6 7.1a3.6 3.6 0 0 0-.1 2.7A3.9 3.9 0 0 0 3.4 12.5c0 3.6 1.7 4.7 4.5 5-.6.6-.6 1.2-.5 2V21',
  },
  {
    key: 'coffee',
    label: 'Buy me a coffee',
    handle: 'shaheer0.0',
    url: EXTERNAL_LINKS.coffee,
    hint: 'Support the work',
    icon: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zm13 1h2a3 3 0 0 1 0 6h-2M6 4v1.5M10 4v1.5M14 4v1.5',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    handle: 'shaheer0.0',
    url: EXTERNAL_LINKS.instagram,
    hint: 'Follow along',
    icon: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM17.5 6.5h.01',
  },
];

export function About(props: { appVersion?: string; mock: boolean; onClose: () => void }) {
  const { appVersion, mock, onClose } = props;

  const open = (url: string) => { void api.openExternal(url); };

  return (
    <Modal onClose={onClose} label="About Phone Optimizer" className="about-modal">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div className="row" style={{ gap: 14, minWidth: 0 }}>
          <img src={logo} alt="" aria-hidden="true" width={56} height={56} style={{ borderRadius: 14, flex: 'none' }} />
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: 22 }}>Phone Optimizer</h2>
            <p className="mono mut" style={{ fontSize: 11.5, marginTop: 4 }}>
              version {appVersion ?? '1.0.0'} · {mock ? 'mock device' : 'ADB'} · Windows
            </p>
          </div>
        </div>
        <button className="win" onClick={onClose} aria-label="Close about">✕</button>
      </div>

      <p className="mut" style={{ fontSize: 13 }}>
        Debloat and tune an Android phone over ADB. No root, no telemetry — backups and logs stay on this PC.
      </p>

      <h2 style={{ fontSize: 15, marginTop: 2 }}>Developed by Shaheer</h2>
      <p className="mut" style={{ fontSize: 12.5 }}>
        Built and maintained by one person. If the app saved you some time, the links below are the best way to say so.
      </p>

      <div className="links">
        {LINKS.map((l) => (
          <button key={l.key} className="link-row" onClick={() => open(l.url)} aria-label={`Open ${l.label} — ${l.handle} in your browser`}>
            <span className="link-ico"><Icon d={l.icon} /></span>
            <span style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
              <span className="link-label">{l.label}</span>
              <span className="mono mut link-handle">{l.handle}</span>
              <span className="mut link-hint">{l.hint}</span>
            </span>
            <span className="link-out" aria-hidden="true">
              <Icon d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
            </span>
          </button>
        ))}
      </div>

      <div className="about-facts">
        <span><b>No root</b> ever required</span>
        <span><b>No telemetry</b></span>
        <span>Every change reviewed and snapshotted first</span>
      </div>

      <p className="mut" style={{ fontSize: 11 }}>
        Links open in your normal browser. The app itself never sends device data anywhere.
      </p>
    </Modal>
  );
}
