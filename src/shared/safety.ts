import type { PackageInfo, PackageDbEntry } from './types';
import { isValidPackageName } from './types';

export type PlannedAction = 'uninstall' | 'disable';

export interface PlannedChange {
  packageName: string;
  action: PlannedAction;
  risk: PackageInfo['risk'];
}

export interface PlanDecision {
  packageName: string;
  allow: boolean;
  reason?: string;
  action?: PlannedAction;
}

export interface BuildPlanResult {
  changes: PlannedChange[];
  rejected: PlanDecision[];
  warnings: { packageName: string; neededBy: string[] }[];
}

export interface BuildPlanOptions {
  /** Package names protected because the user uses a matching feature. */
  protectedByFeature?: Set<string>;
  /** Explicit allowed risk levels. Locked is ALWAYS excluded regardless. */
  allowedRisks?: Set<PackageInfo['risk']>;
}

const DEFAULT_ALLOWED: Set<PackageInfo['risk']> = new Set(['safe', 'caution', 'expert']);

/**
 * Central safety gate. EVERY removal/disable path (UI button, preset, script,
 * IPC handler) must route through this. Rules enforced:
 *  - locked packages are never allowed (hard, first check)
 *  - feature-protected packages are never allowed
 *  - only allowed risk levels pass
 *  - package name must be valid (no injection)
 *  - a package in another installed package's `neededBy` is allowed but warned
 */
export function buildPlan(
  selected: PackageInfo[],
  allInstalled: PackageInfo[],
  dbIndex: Map<string, PackageDbEntry>,
  opts: BuildPlanOptions = {},
): BuildPlanResult {
  const allowed = opts.allowedRisks ?? DEFAULT_ALLOWED;
  const protectedSet = opts.protectedByFeature ?? new Set<string>();
  const changes: PlannedChange[] = [];
  const rejected: PlanDecision[] = [];

  const installedNames = new Set(allInstalled.map((p) => p.packageName));

  for (const p of selected) {
    const name = p.packageName;
    if (!isValidPackageName(name)) {
      rejected.push({ packageName: name, allow: false, reason: 'invalid package name' });
      continue;
    }
    // Locked check FIRST and unconditionally (DB may still say locked even if UI lied).
    const dbEntry = dbIndex.get(name);
    const effectiveRisk = dbEntry?.risk === 'locked' ? 'locked' : p.risk;
    if (effectiveRisk === 'locked') {
      rejected.push({ packageName: name, allow: false, reason: 'locked system package' });
      continue;
    }
    if (protectedSet.has(name)) {
      rejected.push({ packageName: name, allow: false, reason: 'required by a feature you use' });
      continue;
    }
    if (!allowed.has(effectiveRisk)) {
      rejected.push({ packageName: name, allow: false, reason: `risk level ${effectiveRisk} not allowed` });
      continue;
    }
    const action: PlannedAction = p.action === 'uninstall' ? 'uninstall' : 'disable';
    changes.push({ packageName: name, action, risk: effectiveRisk });
  }

  // Dependency warnings across the final plan.
  const plannedNames = new Set(changes.map((c) => c.packageName));
  const dependents = new Map<string, string[]>();
  for (const p of allInstalled) {
    for (const dep of p.dependsOn) {
      dependents.set(dep, [...(dependents.get(dep) ?? []), p.packageName]);
    }
  }
  const warnings: { packageName: string; neededBy: string[] }[] = [];
  for (const c of changes) {
    const entry = dbIndex.get(c.packageName);
    const needed = new Set([...(entry?.neededBy ?? []), ...(dependents.get(c.packageName) ?? [])]);
    const relevant = [...needed].filter((n) => installedNames.has(n) && !plannedNames.has(n));
    if (relevant.length) warnings.push({ packageName: c.packageName, neededBy: relevant });
  }

  return { changes, rejected, warnings };
}

/** True if any planned package would break something (used to gate the confirm button). */
export function planHasBlockingWarnings(result: BuildPlanResult): boolean {
  return result.warnings.length > 0;
}
