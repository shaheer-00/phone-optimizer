import { describe, it, expect } from 'vitest';
import { buildGrandmaPlan, missingEssentials, type GrandmaOptions } from '@shared/grandma';
import { resolveProtectSet } from '@shared/protect';
import type { PackageDbEntry, PackageInfo } from '@shared/types';

function pkg(name: string, risk: PackageInfo['risk'], opts: Partial<PackageInfo> = {}): PackageInfo {
  return {
    id: name, name, packageName: name, system: true, user: false, disabled: false,
    risk, action: risk === 'safe' ? 'uninstall' : 'disable', description: '',
    dependsOn: [], neededBy: [], featureTags: [], selected: false, ...opts,
  };
}

const packages: PackageInfo[] = [
  // essentials
  pkg('com.android.dialer', 'expert'),
  pkg('com.android.mms', 'caution'),
  pkg('com.android.launcher3', 'safe'),
  pkg('com.android.inputmethod.latin', 'safe'),
  pkg('com.sec.android.app.camera', 'safe'),
  pkg('com.sec.android.app.clockpackage', 'caution'),
  pkg('com.sec.android.gallery3d', 'safe'),
  // bloat
  pkg('com.bloat.one', 'safe'),
  pkg('com.bloat.two', 'safe'),
  pkg('com.bloat.careful', 'caution'),
  pkg('com.bloat.risky', 'expert'),
  pkg('com.bloat.mystery', 'unlisted'),
  pkg('com.bloat.needymodule', 'safe', { neededBy: ['com.bloat.one'] }),
  // google
  pkg('com.google.android.gms', 'expert'),
  pkg('com.android.vending', 'expert'),
  pkg('com.google.android.gsf', 'expert'),
  // user-installed
  pkg('com.bank.app', 'safe', { system: false, user: true, action: 'uninstall' }),
  pkg('org.example.chrome', 'caution', { system: false, user: true }),
];

// com.bloat.one depends on com.bloat.needymodule
packages.find((p) => p.packageName === 'com.bloat.one')!.dependsOn = ['com.bloat.needymodule'];

const protect = resolveProtectSet({
  roles: { dialer: 'com.android.dialer', sms: 'com.android.mms', home: 'com.android.launcher3' },
  ime: 'com.android.inputmethod.latin/.LatinIME',
  accessibility: [],
  installed: packages.map((p) => p.packageName),
});

const index = new Map<string, PackageDbEntry>();

function opts(over: Partial<GrandmaOptions> = {}): GrandmaOptions {
  return {
    level: 'standard',
    removePlay: false,
    unticked: [],
    notifyApps: [],
    permissionApps: [],
    privacy: { background: false, strictPermissions: false, blockInstalls: false, privateDns: false, adbOff: false },
    setup: { fontScale: 1, animations: 'default', screenTimeoutMs: 60000 },
    ...over,
  };
}

const names = (plan: ReturnType<typeof buildGrandmaPlan>) => ({
  removals: plan.removals.map((r) => r.packageName),
  disables: plan.disables.map((r) => r.packageName),
});

describe('buildGrandmaPlan — protection', () => {
  it('never removes or disables anything in the protect set, at any level', () => {
    for (const level of ['gentle', 'standard', 'aggressive'] as const) {
      const plan = buildGrandmaPlan(packages, index, protect, opts({ level }));
      for (const id of [...names(plan).removals, ...names(plan).disables]) {
        expect(protect.has(id), `${level}: ${id}`).toBe(false);
      }
    }
  });

  it('never touches user-installed apps', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ level: 'aggressive' }));
    expect(names(plan).removals).not.toContain('com.bank.app');
    expect(names(plan).disables).not.toContain('com.bank.app');
  });

  it('never touches unlisted packages', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ level: 'aggressive' }));
    expect(names(plan).removals).not.toContain('com.bloat.mystery');
    expect(names(plan).disables).not.toContain('com.bloat.mystery');
  });

  it('lists the protected packages so the UI can show them', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts());
    expect(plan.protected).toContain('com.android.dialer');
    expect(plan.protected).toContain('com.android.inputmethod.latin');
  });
});

describe('buildGrandmaPlan — levels', () => {
  it('gentle removes only safe packages', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ level: 'gentle' }));
    expect(names(plan).removals).toContain('com.bloat.one');
    expect(names(plan).disables).toEqual([]);
  });

  it('standard disables caution instead of uninstalling it', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ level: 'standard' }));
    expect(names(plan).removals).toContain('com.bloat.one');
    expect(names(plan).disables).toContain('com.bloat.careful');
    expect(names(plan).removals).not.toContain('com.bloat.careful');
  });

  it('aggressive also disables expert', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ level: 'aggressive' }));
    expect(names(plan).disables).toContain('com.bloat.risky');
    expect(names(plan).removals).not.toContain('com.bloat.risky');
  });
});

describe('buildGrandmaPlan — dependents', () => {
  it('never uninstalls something a kept package depends on', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ level: 'gentle' }));
    expect(names(plan).removals).not.toContain('com.bloat.needymodule');
  });

  it('disables it at aggressive instead', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ level: 'aggressive' }));
    expect(names(plan).disables).toContain('com.bloat.needymodule');
  });
});

describe('buildGrandmaPlan — unticked', () => {
  it('drops an unticked package and says why', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ unticked: ['com.bloat.two'] }));
    expect(names(plan).removals).not.toContain('com.bloat.two');
    expect(plan.skipped.some((s) => s.packageName === 'com.bloat.two' && s.reason === 'unticked')).toBe(true);
  });
});

describe('buildGrandmaPlan — Play switch', () => {
  it('adds exactly gms, vending and gsf when aggressive and switched on', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ level: 'aggressive', removePlay: true }));
    for (const id of ['com.google.android.gms', 'com.android.vending', 'com.google.android.gsf']) {
      expect(names(plan).disables).toContain(id);
    }
  });

  it('is ignored below aggressive', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ level: 'standard', removePlay: true }));
    expect(names(plan).disables).not.toContain('com.google.android.gms');
  });

  it('never uninstalls them, only disables', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({ level: 'aggressive', removePlay: true }));
    expect(names(plan).removals).not.toContain('com.google.android.gms');
  });
});

describe('buildGrandmaPlan — privacy and setup', () => {
  it('blocks APK installs for every kept user app plus the browser', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({
      privacy: { background: false, strictPermissions: false, blockInstalls: true, privateDns: false, adbOff: false },
    }));
    const installrows = plan.privacy.filter((r) => r.op === 'REQUEST_INSTALL_PACKAGES').map((r) => r.packageName);
    expect(installrows).toContain('com.bank.app');
    expect(installrows).toContain('org.example.chrome');
    expect(installrows).not.toContain('com.android.systemui');
  });

  it('adds background rows only when asked, skipping notify apps', () => {
    const on = buildGrandmaPlan(packages, index, protect, opts({
      notifyApps: ['com.bank.app'],
      privacy: { background: true, strictPermissions: false, blockInstalls: false, privateDns: false, adbOff: false },
    }));
    const bg = on.privacy.filter((r) => r.op === 'RUN_ANY_IN_BACKGROUND').map((r) => r.packageName);
    expect(bg).toContain('org.example.chrome');
    expect(bg).not.toContain('com.bank.app');

    const off = buildGrandmaPlan(packages, index, protect, opts());
    expect(off.privacy.filter((r) => r.op === 'RUN_ANY_IN_BACKGROUND')).toEqual([]);
  });

  it('adds the strict permission rows for kept user apps', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({
      privacy: { background: false, strictPermissions: true, blockInstalls: false, privateDns: false, adbOff: false },
    }));
    const ops = new Set(plan.privacy.map((r) => r.op));
    expect(ops.has('CAMERA')).toBe(true);
    expect(ops.has('FINE_LOCATION')).toBe(true);
    expect(ops.has('READ_SMS')).toBe(true);
  });

  it('emits settings rows for font, animation and timeout', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({
      setup: { fontScale: 1.3, animations: 'half', screenTimeoutMs: 60000 },
    }));
    const keys = plan.setup.map((s) => s.key);
    expect(keys).toContain('font_scale');
    expect(keys).toContain('window_animation_scale');
    expect(keys).toContain('screen_off_timeout');
    expect(plan.setup.find((s) => s.key === 'font_scale')!.value).toBe('1.3');
  });

  it('puts adb_enabled last when asked to turn debugging off', () => {
    const plan = buildGrandmaPlan(packages, index, protect, opts({
      privacy: { background: false, strictPermissions: false, blockInstalls: false, privateDns: true, adbOff: true },
    }));
    const keys = plan.setup.map((s) => s.key);
    expect(keys).toContain('private_dns_mode');
    expect(keys[keys.length - 1]).toBe('adb_enabled');
    expect(plan.setup.find((s) => s.key === 'adb_enabled')!.value).toBe('0');
  });
});

describe('missingEssentials', () => {
  it('reports a role holder that is no longer installed', () => {
    const missing = missingEssentials({
      roles: { dialer: 'com.android.dialer', sms: 'com.android.mms' },
      ime: 'com.android.inputmethod.latin/.LatinIME',
      accessibility: [],
      installed: ['com.android.dialer'],
    });
    expect(missing).toContain('com.android.mms');
    expect(missing).toContain('com.android.inputmethod.latin');
    expect(missing).not.toContain('com.android.dialer');
  });

  it('says nothing when every essential is present or unknown', () => {
    expect(missingEssentials({
      roles: { dialer: 'com.android.dialer' }, ime: null, accessibility: [], installed: ['com.android.dialer'],
    })).toEqual([]);
  });
});
