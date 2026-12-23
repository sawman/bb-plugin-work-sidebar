import { withPatchBehaviorGates } from "./bb-plugin-behavior-gates.mjs";
import { execFileSync } from "node:child_process";
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(
  await readFile(join(repoRoot, "bb-plugins/registry.json"), "utf8"),
);
const args = new Set(process.argv.slice(2));
const deploy = args.has("--deploy");
const keepWorkspace = args.has("--keep-workspace");
const appRoot = process.env.BB_APP_ROOT ??
  "/Applications/bb.app/Contents/Resources/app.asar.unpacked/node_modules/bb-app";
const appPackage = JSON.parse(await readFile(join(appRoot, "package.json"), "utf8"));
const version = appPackage.version;
const targetBbCli = process.env.BB_PATCH_BB_CLI ??
  join(appRoot, "host-daemon/dist/bb");
const plan = registry.versions[version];
const localSource = process.env.BB_PATCH_SOURCE_ROOT;

if (plan === undefined) {
  throw new Error(
    `No catalog entry for installed BB ${version}. Add its source tag and rebase each patch before syncing.`,
  );
}
if (plan.strictStaging && deploy) {
  throw new Error(`BB ${version} sync is staging only. Use the versioned deployment runbook.`);
}
if (plan.strictStaging && !localSource) {
  throw new Error(`BB ${version} sync requires BB_PATCH_SOURCE_ROOT pointing to the exact local release source.`);
}

const coreArtifacts = [
  ...new Map(
    plan.patches.flatMap((entry) =>
      (entry.coreArtifacts ?? []).map((artifact) => [
        artifact.targetPath,
        artifact,
      ]),
    ),
  ).values(),
];
const coreTests = plan.patches.flatMap((entry) => entry.coreTests ?? []);

function run(command, commandArgs, options = {}) {
  console.log(`$ ${[command, ...commandArgs].join(" ")}`);
  execFileSync(command, commandArgs, { stdio: "inherit", env: standaloneBbEnvironment, ...options });
}

function sourcePatch(entry) {
  return join(repoRoot, entry.sourcePatch);
}

function installedPluginDir(pluginId) {
  return join(appRoot, "server/dist/builtin-plugins", pluginId, "dist");
}

const standaloneBbEnvironment = { ...process.env };
delete standaloneBbEnvironment.BB_CLI;
if (plan.pnpmLocalVirtualStore) {
  // pnpm 12's global layout drops Tasks' @tiptap/pm peer from the frozen graph.
  // Use the same local layout for install and pnpm's nested pre-script checks.
  standaloneBbEnvironment.PNPM_CONFIG_ENABLE_GLOBAL_VIRTUAL_STORE = "false";
}

function runTurbo(task, packageName) {
  const turboArgs = ["run", task, `--filter=${packageName}`, "--force"];
  // Turbo's strict mode drops the pnpm setting before it starts scripts.
  if (plan.pnpmLocalVirtualStore) turboArgs.push("--env-mode=loose");
  run(join(sourceRoot, "node_modules/.bin/turbo"), turboArgs, { cwd: sourceRoot });
}

const pluginArtifactNames = [
  "server.js",
  "server.js.map",
  "server.meta.json",
  "app.js",
  "app.css",
  "app.meta.json",
];

async function copyPluginArtifacts(from, to) {
  await mkdir(to, { recursive: true });
  for (const file of pluginArtifactNames) {
    try {
      await copyFile(join(from, file), join(to, file));
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
}

async function verifyStrictBuild(entry, dist, sourceSdkVersion) {
  const required = new Set([...pluginArtifactNames, "package.json"]);
  const files = await readdir(dist, { withFileTypes: true });
  if (files.length !== required.size || files.some(file => !file.isFile() || !required.has(file.name))) {
    throw new Error(`Unexpected ${entry.pluginId} artifact inventory: ${files.map(file => file.name).sort().join(", ")}`);
  }
  for (const name of ["app.meta.json", "server.meta.json"]) {
    const metadata = JSON.parse(await readFile(join(dist, name), "utf8"));
    if (metadata.pluginId !== entry.pluginId || metadata.builtWith?.bbVersion !== version ||
        metadata.builtWith?.pluginSdkVersion !== sourceSdkVersion || metadata.sdkVersion !== sourceSdkVersion) {
      throw new Error(`Unexpected ${entry.pluginId} build metadata in ${name}.`);
    }
  }
  const runtimePackage = await readFile(join(dist, "package.json"));
  const pristinePackage = await readFile(join(installedPluginDir(entry.pluginId), "package.json"));
  if (!runtimePackage.equals(pristinePackage)) {
    throw new Error(`Unexpected ${entry.pluginId} runtime package. Review the versioned artifact inventory.`);
  }
}

async function copyCoreArtifact(from, to) {
  await mkdir(dirname(to), { recursive: true });
  await copyFile(from, to);
}

const workspace = await mkdtemp(join(tmpdir(), `bb-plugin-sync-${version}-`));
const sourceRoot = join(workspace, "bb");
const stagingRoot = join(
  process.env.BB_PATCH_STAGING_ROOT ?? join(process.env.HOME ?? "", ".bb/patch-staging"),
  `bb-${version}-${new Date().toISOString().replaceAll(/[:.]/g, "-")}`,
);
let pendingStage;

// Node 25 starts without a browser localStorage implementation unless this is
// supplied. Official plugin UI suites share that storage and are racy under
// file parallelism, so every cataloged plugin suite is isolated and serial.
const pluginTestEnvironment = {
  ...standaloneBbEnvironment,
  NODE_OPTIONS: [
    standaloneBbEnvironment.NODE_OPTIONS,
    `--localstorage-file=${join(workspace, "plugin-tests.localstorage.json")}`,
  ].filter(Boolean).join(" "),
};

try {
  // A previously fetched release checkout permits an entirely local preflight.
  // The immutable commit check below remains mandatory in either mode.
  run("git", localSource
    ? ["clone", "--no-hardlinks", localSource, sourceRoot]
    : ["clone", "--depth", "1", "--branch", plan.sourceRef, registry.coreRepository, sourceRoot]);
  const actualCommit = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: sourceRoot,
    encoding: "utf8",
  }).trim();
  if (actualCommit !== plan.sourceCommit) {
    throw new Error(
      `Source tag ${plan.sourceRef} resolved to ${actualCommit}, expected ${plan.sourceCommit}. Refusing to build.`,
    );
  }
  const sourceSdkVersion = JSON.parse(
    await readFile(join(sourceRoot, "packages/plugin-sdk/package.json"), "utf8"),
  ).version;

  for (const entry of plan.patches) {
    run("git", ["apply", "--check", sourcePatch(entry)], { cwd: sourceRoot });
  }
  for (const entry of plan.patches) {
    run("git", ["apply", sourcePatch(entry)], { cwd: sourceRoot });
  }
  run("pnpm", ["install", "--frozen-lockfile"], { cwd: sourceRoot });
  // Plugin tests import the SDK testing runtime. In newer BB releases pnpm
  // links its workspace package before that runtime's dist is built.
  runTurbo("build", "@get-bb/plugin-sdk");
  await withPatchBehaviorGates({
    repoRoot, sourceRoot, version, plan, run, env: pluginTestEnvironment,
  }, async () => {
    if (coreArtifacts.length > 0) {
      runTurbo("build", "@bb/server");
      for (const artifact of coreArtifacts) {
        await copyCoreArtifact(
          join(sourceRoot, artifact.sourcePath),
          join(stagingRoot, "core", artifact.targetPath),
        );
      }
    }

    if (coreTests.length > 0) {
      runTurbo("typecheck", "@bb/server");
      run("pnpm", [
        "--filter",
        "@bb/server",
        "exec",
        "vitest",
        "run",
        "--no-file-parallelism",
        ...coreTests,
      ], {
        cwd: sourceRoot,
      });
    }
    for (const entry of plan.patches) {
      run("pnpm", [
        "--filter",
        entry.turboFilter,
        "exec",
        "vitest",
        "run",
        "--no-file-parallelism",
      ], { cwd: sourceRoot, env: pluginTestEnvironment });
      runTurbo("typecheck", entry.turboFilter);
      // Some official plugins import the SDK runtime rather than vendoring its
      // declarations. Build their dependency closure before the standalone CLI
      // build so module resolution tests the artifact we will actually stage.
      runTurbo("build", entry.turboFilter);
      const pluginRoot = join(sourceRoot, entry.pluginPath);
      const dist = join(pluginRoot, "dist");
      if (plan.strictStaging) await rm(dist, { recursive: true, force: true });
      run(targetBbCli, ["plugin", "build", "."], {
        cwd: pluginRoot,
        env: standaloneBbEnvironment,
      });
      if (plan.strictStaging) {
        await verifyStrictBuild(entry, dist, sourceSdkVersion);
      } else {
        const metadata = JSON.parse(await readFile(join(dist, "server.meta.json"), "utf8"));
        if (metadata.pluginId !== entry.pluginId || metadata.builtWith?.bbVersion !== version ||
            metadata.builtWith?.pluginSdkVersion !== sourceSdkVersion || metadata.sdkVersion !== sourceSdkVersion) {
          throw new Error(`Unexpected ${entry.pluginId} build metadata.`);
        }
        await copyPluginArtifacts(dist, join(stagingRoot, entry.pluginId));
      }
    }

    if (plan.strictStaging) {
      await mkdir(dirname(stagingRoot), { recursive: true });
      pendingStage = await mkdtemp(join(dirname(stagingRoot), ".bb-stage-"));
      for (const entry of plan.patches) {
        const target = join(pendingStage, entry.pluginId);
        await mkdir(target);
        for (const name of pluginArtifactNames) {
          await copyFile(join(sourceRoot, entry.pluginPath, "dist", name), join(target, name));
        }
      }
    }
    await writeFile(
      join(pendingStage ?? stagingRoot, "manifest.json"),
      `${JSON.stringify({ version, sdkVersion: sourceSdkVersion, sourceRef: plan.sourceRef, sourceCommit: plan.sourceCommit, patches: plan.patches, retiredPatches: plan.retiredPatches ?? [], coreArtifacts }, null, 2)}\n`,
    );
    if (pendingStage !== undefined) {
      await rename(pendingStage, stagingRoot);
      pendingStage = undefined;
    }
    console.log(`Verified build staged at ${stagingRoot}`);

    if (!deploy) {
      console.log(plan.strictStaging
        ? "Staging only. Follow the versioned deployment runbook."
        : "Not deployed. Re-run with --deploy after reviewing the staged artifacts.");
      process.exitCode = 0;
    } else {
      const backupRoot = join(
        process.env.BB_PATCH_BACKUP_ROOT ?? join(process.env.HOME ?? "", ".bb/patch-backups"),
        `bb-${version}-${new Date().toISOString().replaceAll(/[:.]/g, "-")}`,
      );
      for (const artifact of coreArtifacts) {
        const target = join(appRoot, artifact.targetPath);
        await copyCoreArtifact(target, join(backupRoot, "core", artifact.targetPath));
        await copyCoreArtifact(
          join(stagingRoot, "core", artifact.targetPath),
          target,
        );
      }
      for (const entry of plan.patches) {
        const target = installedPluginDir(entry.pluginId);
        await copyPluginArtifacts(target, join(backupRoot, entry.pluginId));
        await copyPluginArtifacts(join(stagingRoot, entry.pluginId), target);
        run("bb", ["plugin", "reload", entry.pluginId]);
      }
      console.log(`Deployed. Previous artifacts backed up at ${backupRoot}`);
      if (coreArtifacts.length > 0) {
        console.log("Restart BB before relying on deployed core artifacts.");
      }
    }
  });
} finally {
  if (pendingStage !== undefined) await rm(pendingStage, { recursive: true, force: true });
  if (!keepWorkspace) await rm(workspace, { recursive: true, force: true });
  else console.log(`Kept source workspace at ${workspace}`);
}
