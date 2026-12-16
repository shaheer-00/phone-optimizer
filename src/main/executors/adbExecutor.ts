import type { DeviceExecutor, Device, DeviceInfo, PackageInfo, ExecResult, DeviceMetrics, RoleHolders, AppOpMode } from '@shared/types';
import {
  parseDevices,
  parseGetprop,
  parsePackageList,
  parseDisabled,
  mergePackageRows,
  toPackageInfo,
  packageDisplayName,
} from '@shared/adbParsers';
import { AdbRunner } from '../adb/adbRunner';

/**
 * Real ADB-backed executor. All package listing happens over the bundled adb.
 * Risk classification is layered on later (milestone 3) — for now every package
 * is 'unlisted' and defaults to leave-alone.
 */
export class AdbExecutor implements DeviceExecutor {
  constructor(private readonly runner: AdbRunner) {}

  async listDevices(): Promise<Device[]> {
    const res = await this.runner.devices();
    if (!res.ok && !res.stdout) {
      // adb server not running / binary failed: surface as empty list.
      return [];
    }
    return parseDevices(res.stdout);
  }

  async getDeviceInfo(serial: string): Promise<DeviceInfo> {
    const devices = await this.listDevices();
    const device = devices.find((d) => d.serial === serial);
    if (!device) {
      throw new Error(`device ${serial} not found`);
    }
    if (device.state !== 'connected') {
      return {
        serial,
        state: device.state,
        model: device.model ?? 'Unknown',
        brand: '',
        androidVersion: '',
        sdk: '',
      };
    }

    const props = parseGetprop(await this.runner.getpropAll(serial));
    const model = props['ro.product.model'] || props['ro.product.vendor.model'] || device.model || 'Unknown';
    const brand = props['ro.product.brand'] || props['ro.product.vendor.brand'] || '';
    const androidVersion = props['ro.build.version.release'] || '';
    const sdk = props['ro.build.version.sdk'] || '';
    const oneui = props['ro.build.version.oneui'] || props['ro.build.version.sem'] || undefined;

    return {
      serial,
      state: device.state,
      model: model.replace(/_/g, ' '),
      brand,
      androidVersion,
      sdk,
      oneui,
      product: props['ro.product.device'] || device.product,
    };
  }

  async listPackages(serial: string, filter?: 'system' | 'user' | 'disabled'): Promise<PackageInfo[]> {
    // One round-trip for the full list, then classification sets.
    const [allRes, systemRes, userRes, disabledRes] = await Promise.all([
      this.runner.shell(serial, ['pm', 'list', 'packages', '-f'], { timeoutMs: 30_000 }),
      this.runner.shell(serial, ['pm', 'list', 'packages', '-s'], { timeoutMs: 30_000 }),
      this.runner.shell(serial, ['pm', 'list', 'packages', '-3'], { timeoutMs: 30_000 }),
      this.runner.shell(serial, ['pm', 'list', 'packages', '-d'], { timeoutMs: 30_000 }),
    ]);

    if (!allRes.ok) {
      throw new Error(allRes.stderr.trim() || 'failed to list packages');
    }

    const all = parsePackageList(allRes.stdout);
    const system = new Set(parsePackageList(systemRes.stdout));
    const user = new Set(parsePackageList(userRes.stdout));
    const disabled = parseDisabled(disabledRes.stdout);

    const rows = mergePackageRows({ all, system, user, disabled });
    const infos = rows.map((row, i) =>
      toPackageInfo(
        row,
        {
          name: packageDisplayName(row.packageName),
          risk: 'unlisted',
          action: 'disable',
          description: '',
          dependsOn: [],
          neededBy: [],
          featureTags: [],
        },
        i,
      ),
    );

    switch (filter) {
      case 'system':
        return infos.filter((p) => p.system);
      case 'user':
        return infos.filter((p) => p.user);
      case 'disabled':
        return infos.filter((p) => p.disabled);
      default:
        return infos;
    }
  }

  uninstallForUser(serial: string, pkg: string): Promise<ExecResult> {
    return this.runner.uninstallForUser(serial, pkg);
  }

  disableForUser(serial: string, pkg: string): Promise<ExecResult> {
    return this.runner.disableForUser(serial, pkg);
  }

  restore(serial: string, pkg: string): Promise<ExecResult> {
    return this.runner.restore(serial, pkg);
  }

  setSetting(serial: string, scope: string, name: string, value: string): Promise<ExecResult> {
    return this.runner.setSetting(serial, scope, name, value);
  }

  getSetting(serial: string, scope: string, name: string): Promise<string> {
    return this.runner.getSetting(serial, scope, name);
  }

  killBackground(serial: string): Promise<ExecResult> {
    return this.runner.killBackground(serial);
  }

  forceStop(serial: string, pkg: string): Promise<ExecResult> {
    return this.runner.forceStop(serial, pkg);
  }

  trimCaches(serial: string): Promise<ExecResult> {
    return this.runner.trimCaches(serial);
  }

  getMetrics(serial: string): Promise<DeviceMetrics> {
    return this.runner.getMetrics(serial);
  }

  pairWireless(host: string, port: number, code: string): Promise<ExecResult> {
    return this.runner.pairWireless(host, port, code);
  }

  connectWireless(host: string, port: number): Promise<ExecResult> {
    return this.runner.connectWireless(host, port);
  }

  getRoles(serial: string): Promise<RoleHolders> {
    return this.runner.getRoles(serial);
  }

  getDefaultIme(serial: string): Promise<string | null> {
    return this.runner.getDefaultIme(serial);
  }

  getAccessibilityPackages(serial: string): Promise<string[]> {
    return this.runner.getAccessibilityPackages(serial);
  }

  getAppOp(serial: string, pkg: string, op: string): Promise<AppOpMode | 'unknown'> {
    return this.runner.getAppOp(serial, pkg, op);
  }

  setAppOp(serial: string, pkg: string, op: string, mode: string): Promise<ExecResult> {
    return this.runner.setAppOp(serial, pkg, op, mode);
  }

  enable(serial: string, pkg: string): Promise<ExecResult> {
    return this.runner.enable(serial, pkg);
  }

  getWmSize(serial: string) { return this.runner.getWmSize(serial); }
  getWmDensity(serial: string) { return this.runner.getWmDensity(serial); }
  deleteSetting(serial: string, scope: string, key: string) { return this.runner.deleteSetting(serial, scope, key); }
  setProp(serial: string, key: string, value: string) { return this.runner.setProp(serial, key, value); }
  getProp(serial: string, key: string) { return this.runner.getProp(serial, key); }
  setWmSize(serial: string, spec: string) { return this.runner.setWmSize(serial, spec); }
  setWmDensity(serial: string, spec: string) { return this.runner.setWmDensity(serial, spec); }
  setRestrictBackgroundData(serial: string, restrict: boolean) { return this.runner.setRestrictBackgroundData(serial, restrict); }
  uninstallSystemUpdates(serial: string, pkg: string) { return this.runner.uninstallSystemUpdates(serial, pkg); }
  compilePackage(serial: string, pkg: string) { return this.runner.compilePackage(serial, pkg); }
  runBgDexopt(serial: string) { return this.runner.runBgDexopt(serial); }
  diagnose(serial: string) { return this.runner.diagnose(serial); }
  analyse(serial: string) { return this.runner.analyse(serial); }
}
