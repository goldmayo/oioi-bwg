import { isDeepStrictEqual } from "node:util";
import { parse } from "yaml";

function additionsOnly(before, after, ignoreDeprecation = false) {
  return Object.entries(before).every(([name, value]) => {
    if (!Object.hasOwn(after, name)) return false;
    if (isDeepStrictEqual(value, after[name])) return true;
    if (!ignoreDeprecation || !value || !after[name]) return false;
    // pnpm may refresh registry warnings on an otherwise unchanged package.
    return isDeepStrictEqual({ ...value, deprecated: null }, { ...after[name], deprecated: null });
  });
}

/** Only narrow an independently verified single-app dependency addition. */
export function isAppDependencyAddition(files, packages, previous, current) {
  const app = packages[0]?.path;
  if (
    packages.length !== 1 ||
    !["apps/web", "apps/console"].includes(app) ||
    !files.includes("pnpm-lock.yaml") ||
    !files.includes(`${app}/package.json`) ||
    files.some((file) => file !== "pnpm-lock.yaml" && !file.startsWith(`${app}/`))
  )
    return false;

  const {
    importers: oldApps,
    packages: oldPkgs,
    snapshots: oldDeps,
    ...oldConfig
  } = parse(previous);
  const { importers, packages: pkgs, snapshots, ...config } = parse(current);
  const { [app]: oldApp, ...othersBefore } = oldApps;
  const { [app]: newApp, ...othersAfter } = importers;
  if (
    config.lockfileVersion !== "9.0" ||
    !isDeepStrictEqual(oldConfig, config) ||
    !othersBefore["."] ||
    !isDeepStrictEqual(othersBefore, othersAfter) ||
    !oldApp ||
    !newApp ||
    isDeepStrictEqual(oldApp, newApp)
  )
    return false;
  const { dependencies: before = {}, ...restBefore } = oldApp;
  const { dependencies: after = {}, ...restAfter } = newApp;
  return (
    isDeepStrictEqual(restBefore, restAfter) &&
    additionsOnly(before, after) &&
    Object.keys(after).some((name) => !Object.hasOwn(before, name)) &&
    Object.entries(after).every(
      ([name, entry]) => Object.hasOwn(before, name) || /^\d+\.\d+\.\d+/.test(entry.version),
    ) &&
    additionsOnly(oldPkgs, pkgs, true) &&
    additionsOnly(oldDeps, snapshots)
  );
}
