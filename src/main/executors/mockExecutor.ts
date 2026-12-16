import type { DeviceExecutor, Device, DeviceInfo, PackageInfo, ExecResult, DeviceMetrics, RoleHolders, AppOpMode } from '@shared/types';

const SERIAL = 'emulator-5554';

interface MockPackageSeed {
  packageName: string;
  name: string;
  system: boolean;
  disabled?: boolean;
  risk: PackageInfo['risk'];
  action: PackageInfo['action'];
  description: string;
  featureTags?: string[];
}

const SEED: MockPackageSeed[] = [
  { packageName: 'com.samsung.android.app.spay', name: 'Samsung Pay', system: true, risk: 'caution', action: 'disable', description: 'Samsung Pay wallet and tap-to-pay.', featureTags: ['samsung-pay'] },
  { packageName: 'com.samsung.android.app.spage', name: 'Bixby Home', system: true, risk: 'safe', action: 'uninstall', description: 'Bixby Home panel on the launcher.', featureTags: ['bixby'] },
  { packageName: 'com.samsung.android.bixby.agent', name: 'Bixby Voice', system: true, risk: 'safe', action: 'uninstall', description: 'Bixby voice assistant service.', featureTags: ['bixby'] },
  { packageName: 'com.samsung.android.knox.analytics.uploader', name: 'Knox Analytics', system: true, risk: 'locked', action: 'disable', description: 'Knox telemetry. Locked: part of the Knox platform.' },
  { packageName: 'com.samsung.android.dex', name: 'Samsung DeX', system: true, risk: 'safe', action: 'disable', description: 'Desktop mode support.', featureTags: ['dex'] },
  { packageName: 'com.samsung.android.honeyboard', name: 'Samsung Keyboard', system: true, risk: 'locked', action: 'disable', description: 'Samsung keyboard. Removing can bootloop devices that use DeX.' },
  { packageName: 'com.samsung.android.intellivoiceservice', name: 'IntelliVoiceService', system: true, risk: 'locked', action: 'disable', description: 'Galaxy AI voice pipeline. Breaks Galaxy AI if removed.' },
  { packageName: 'com.android.systemui', name: 'System UI', system: true, risk: 'locked', action: 'disable', description: 'Core system UI. Never remove.' },
  { packageName: 'com.google.android.apps.bard', name: 'Google Gemini', system: false, risk: 'caution', action: 'uninstall', description: 'Gemini AI assistant app.', featureTags: ['gemini'] },
  { packageName: 'com.google.android.carrier', name: 'Carrier Services', system: true, risk: 'safe', action: 'disable', description: 'Carrier services / RCS support.' },
  { packageName: 'com.samsung.android.app.notes', name: 'Samsung Notes', system: false, risk: 'caution', action: 'uninstall', description: 'Samsung Notes app.' },
  { packageName: 'com.facebook.katana', name: 'Facebook', system: false, risk: 'safe', action: 'uninstall', description: 'Facebook app (preinstalled bloat on some carriers).' },
];

export class MockExecutor implements DeviceExecutor {
  async listDevices(): Promise<Device[]> {
    return [{ serial: SERIAL, state: 'connected', model: 'Galaxy S23', product: 'dm3q', transport: 'usb' }];
  }

  async getDeviceInfo(serial: string): Promise<DeviceInfo> {
    return {
      serial,
      state: 'connected',
      model: 'Galaxy S23',
      brand: 'samsung',
      androidVersion: '14',
      sdk: '34',
      oneui: '6.1',
      product: 'dm3q',
    };
  }

  async listPackages(_serial: string, filter?: 'system' | 'user' | 'disabled'): Promise<PackageInfo[]> {
    let list: PackageInfo[] = SEED.map((s, i) => ({
      id: String(i + 1),
      packageName: s.packageName,
      name: s.name,
      system: s.system,
      user: !s.system,
      disabled: s.disabled ?? false,
      risk: s.risk,
      action: s.action,
      description: s.description,
      dependsOn: [],
      neededBy: [],
      featureTags: s.featureTags ?? [],
      selected: false,
    }));
    if (filter === 'system') list = list.filter((p) => p.system);
    if (filter === 'user') list = list.filter((p) => p.user);
    if (filter === 'disabled') list = list.filter((p) => p.disabled);
    return list;
  }

  async uninstallForUser(_serial: string, pkg: string): Promise<ExecResult> {
    return { ok: true, output: `Success\nuninstalled ${pkg} for user 0` };
  }

  async disableForUser(_serial: string, pkg: string): Promise<ExecResult> {
    return { ok: true, output: `Package ${pkg} new state: disabled-user` };
  }

  async restore(_serial: string, pkg: string): Promise<ExecResult> {
    return { ok: true, output: `Package ${pkg} installed for user 0` };
  }

  async setSetting(_serial: string, scope: string, name: string, value: string): Promise<ExecResult> {
    return { ok: true, output: `set ${scope}/${name}=${value}` };
  }

  async getSetting(_serial: string, _scope: string, _name: string): Promise<string> {
    return '';
  }

  async killBackground(_serial: string): Promise<ExecResult> {
    return { ok: true, output: 'killed background processes' };
  }

  async forceStop(_serial: string, pkg: string): Promise<ExecResult> {
    return { ok: true, output: `force-stopped ${pkg}` };
  }

  async trimCaches(_serial: string): Promise<ExecResult> {
    return { ok: true, output: 'caches trimmed' };
  }

  async getMetrics(_serial: string): Promise<DeviceMetrics> {
    return {
      ram: { usedPct: 62, usedGb: 7.4, totalGb: 12 },
      storage: { usedPct: 58, usedGb: 148, totalGb: 256 },
      battery: { levelPct: 82, temperatureC: 33.4, charging: false },
    };
  }

  async pairWireless(host: string, port: number, code: string): Promise<ExecResult> {
    return { ok: true, output: `Successfully paired to ${host}:${port} [guid=mock] (code ${'*'.repeat(code.length)})` };
  }

  async connectWireless(host: string, port: number): Promise<ExecResult> {
    return { ok: true, output: `connected to ${host}:${port}` };
  }

  async getRoles(_serial: string): Promise<RoleHolders> {
    return {
      dialer: 'com.samsung.android.dialer',
      sms: 'com.samsung.android.messaging',
      home: 'com.sec.android.app.launcher',
      browser: 'com.sec.android.app.sbrowser',
    };
  }

  async getDefaultIme(_serial: string): Promise<string | null> {
    return 'com.samsung.android.honeyboard';
  }

  async getAccessibilityPackages(_serial: string): Promise<string[]> {
    return [];
  }

  async getAppOp(_serial: string, _pkg: string, _op: string): Promise<AppOpMode | 'unknown'> {
    return 'default';
  }

  async setAppOp(_serial: string, pkg: string, op: string, mode: string): Promise<ExecResult> {
    return { ok: true, output: `${pkg} ${op}=${mode}` };
  }

  async enable(_serial: string, pkg: string): Promise<ExecResult> {
    return { ok: true, output: `enabled ${pkg}` };
  }

  async getWmSize(_serial: string) {
    return { physical: '1080x2400', override: null };
  }
  async getWmDensity(_serial: string): Promise<string | null> {
    return '420';
  }
  async deleteSetting(_serial: string, scope: string, key: string): Promise<ExecResult> {
    return { ok: true, output: `deleted ${scope}/${key}` };
  }
  async setProp(_serial: string, key: string, value: string): Promise<ExecResult> {
    return { ok: true, output: `${key}=${value}` };
  }
  async getProp(_serial: string, _key: string): Promise<string> {
    return 'skiagl';
  }
  async setWmSize(_serial: string, spec: string): Promise<ExecResult> {
    return { ok: true, output: `size ${spec}` };
  }
  async setWmDensity(_serial: string, spec: string): Promise<ExecResult> {
    return { ok: true, output: `density ${spec}` };
  }
  async setRestrictBackgroundData(_serial: string, restrict: boolean): Promise<ExecResult> {
    return { ok: true, output: `restrict-background ${restrict}` };
  }
  async uninstallSystemUpdates(_serial: string, pkg: string): Promise<ExecResult> {
    return { ok: true, output: `updates removed ${pkg}` };
  }
  async compilePackage(_serial: string, pkg: string): Promise<ExecResult> {
    return { ok: true, output: `compiled ${pkg}` };
  }
  async runBgDexopt(_serial: string): Promise<ExecResult> {
    return { ok: true, output: 'dexopt done' };
  }
  async diagnose(_serial: string) {
    return {
      storage: [
        { label: 'App Size', bytes: 19_327_352_832 },
        { label: 'Photos Size', bytes: 8_589_934_592 },
        { label: 'System Size', bytes: 4_294_967_296 },
      ],
      wakeLocks: [
        { name: '*job*/com.example.sync', ms: 1_800_000 },
        { name: 'AudioMix', ms: 240_000 },
      ],
      renderer: { setting: null, prop: 'skiagl' },
    };
  }
  async analyse(_serial: string) {
    const mk = (pkg: string, system: boolean, mah: number, ms: number, perms: string[] = [], installer: string | null = 'com.android.vending') =>
      ({ packageName: pkg, uid: 10100, system, installer, permissions: perms, batteryMah: mah, usageMs: ms });
    return {
      apps: [
        mk('com.samsung.android.app.spage', true, 12, 0),
        mk('com.instagram.android', false, 142, 8_040_000),
        mk('com.whatsapp', false, 96, 13_440_000),
        mk('com.totally.fine', false, 61, 120_000, ['android.permission.RECEIVE_SMS', 'android.permission.BIND_ACCESSIBILITY_SERVICE'], null),
        mk('com.google.android.gms', true, 101, 0, ['android.permission.ACCESS_FINE_LOCATION']),
      ],
      wakeLocks: [{ name: '*job*/com.instagram.android', ms: 1_800_000 }],
      capacityMah: 5000,
      drainMah: 812,
      readErrors: [],
    };
  }
}
