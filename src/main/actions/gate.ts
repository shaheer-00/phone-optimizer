import type { PackageDbEntry, PackageInfo } from '@shared/types';
import type { GrandmaPlan } from '@shared/grandma';
import { buildPlan } from '@shared/safety';

/**
 * Put a Grandma plan through the central safety gate.
 *
 * The plan builder already refuses essentials, but the gate is the authority:
 * it re-checks locked packages, validates names, and re-maps the action. This
 * function exists so the IPC handler holds no policy of its own — and so the
 * policy can be tested without Electron.
 */
export function gateGrandmaPlan(
  packages: PackageInfo[],
  plan: GrandmaPlan,
  index: Map<string, PackageDbEntry>,
  protect: Set<string>,
): { removals: GrandmaPlan['removals']; disables: GrandmaPlan['disables']; skipped: GrandmaPlan['skipped'] } {
  const selected: PackageInfo[] = [...plan.removals, ...plan.disables]
    .map((row) => {
      const p = packages.find((x) => x.packageName === row.packageName);
      if (!p) return null;
      const removable = plan.removals.some((r) => r.packageName === row.packageName);
      return { ...p, action: removable ? 'uninstall' : 'disable' } as PackageInfo;
    })
    .filter((p): p is PackageInfo => p !== null);

  const gated = buildPlan(selected, packages, index, {
    allowedRisks: new Set(['safe', 'caution', 'expert']),
    protectedByFeature: protect,
  });

  const actionOf = new Map(gated.changes.map((c) => [c.packageName, c.action]));
  return {
    removals: plan.removals.filter((r) => actionOf.get(r.packageName) === 'uninstall'),
    disables: plan.disables.filter((r) => actionOf.get(r.packageName) === 'disable'),
    skipped: [
      ...plan.skipped,
      ...gated.rejected.map((r) => ({ packageName: r.packageName, reason: r.reason ?? 'rejected' })),
    ],
  };
}
