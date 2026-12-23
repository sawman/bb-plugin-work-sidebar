#!/usr/bin/env python3
"""Verify an accepted exact stage; optionally copy with backup and readback.

Separate from patch-sync's build pipeline (BBPLUG-434). Never reloads plugins.
Default invocation is read-only. --deploy requires an unused backup directory.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

PLUGIN_IDS = ("ask-user-question", "tasks", "automations")
BUILTINS_PATH = Path("server/dist/builtin-plugins")


def read_json(path):
    return json.loads(path.read_text())


def verify_file(path, expected):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"Missing required artifact: {path}")
    payload = path.read_bytes()
    if len(payload) != expected["size"] or hashlib.sha256(payload).hexdigest() != expected["sha256"]:
        raise ValueError(f"Artifact size/hash mismatch: {path}")


def verify_metadata(folder, plugin, manifest):
    for name in ("server.meta.json", "app.meta.json"):
        metadata = read_json(folder / name)
        if (metadata.get("pluginId") != plugin
                or metadata.get("sdkVersion") != manifest["sdkVersion"]
                or metadata.get("builtWith") != {
                    "bbVersion": manifest["bbVersion"],
                    "pluginSdkVersion": manifest["sdkVersion"],
                }):
            raise ValueError(f"Artifact identity/version mismatch: {folder / name}")


def verify_stage(manifest, stage):
    if ({plugin["pluginId"] for plugin in manifest["plugins"]} != {"ask-user-question", "tasks"}
            or len(manifest["plugins"]) != 2):
        raise ValueError("Manifest must include Questions and Tasks exactly once")
    required = set(manifest["requiredFiles"])
    if required != {"server.js", "server.js.map", "server.meta.json", "app.js", "app.css", "app.meta.json"}:
        raise ValueError("Manifest must name all six required artifacts")
    for plugin in manifest["plugins"]:
        if plugin["installedPath"] != f"server/dist/builtin-plugins/{plugin['pluginId']}/dist":
            raise ValueError(f"Unexpected installed artifact path: {plugin['pluginId']}")
        entries = plugin["artifacts"]
        if {entry["file"] for entry in entries} != required or len(entries) != len(required):
            raise ValueError(f"Incomplete artifact manifest: {plugin['pluginId']}")
        for entry in entries:
            verify_file(stage / plugin["pluginId"] / entry["file"], entry)
        verify_file_set(stage / plugin["pluginId"], required)
        verify_metadata(stage / plugin["pluginId"], plugin["pluginId"], manifest)
    receipt = manifest.get("stageReceipt")
    if manifest["bbVersion"] == "0.52.0" and receipt is None:
        raise ValueError("A pinned 0.52.0 stage receipt is required")
    if receipt is not None:
        verify_file(stage / "manifest.json", receipt)
        verify_file_set(stage, {"manifest.json"} | {
            f"{plugin['pluginId']}/{name}" for plugin in manifest["plugins"] for name in required
        })


def verify_file_set(folder, expected):
    directories = {parent.as_posix() for name in expected for parent in Path(name).parents}
    if folder.is_symlink():
        raise ValueError(f"Artifact directory is a symlink: {folder}")
    actual = set()
    unexpected = set()
    for path in folder.rglob("*"):
        relative = path.relative_to(folder).as_posix()
        if path.is_symlink():
            unexpected.add(relative)
        elif path.is_dir():
            if relative not in directories:
                unexpected.add(relative)
        elif path.is_file():
            actual.add(relative)
        else:
            unexpected.add(relative)
    if actual != expected or unexpected:
        raise ValueError(
            f"Artifact file set mismatch: {folder}; "
            f"missing={sorted(expected - actual)}; unexpected={sorted((actual - expected) | unexpected)}"
        )


def pristine_scope(baseline):
    scope = baseline.get("artifactScope", "dist")
    if scope not in ("dist", "plugin-directory"):
        raise ValueError(f"Unknown pristine artifact scope: {scope}")
    return scope


def verify_baseline_manifest(manifest, baseline):
    if {entry["pluginId"] for entry in baseline["artifacts"]} != set(PLUGIN_IDS):
        raise ValueError("Unexpected pristine plugin inventory")
    if manifest["bbVersion"] == "0.52.0":
        if (pristine_scope(baseline) != "plugin-directory"
                or baseline.get("bbVersion") != manifest["bbVersion"]
                or baseline.get("pluginSdkVersion") != manifest["sdkVersion"]
                or baseline.get("sourceCommit") != manifest.get("sourceCommit")):
            raise ValueError("Pristine rollback must match the exact 0.52.0 release and full plugin inventory")
        for plugin, expected in zip(PLUGIN_IDS, (8, 11, 14)):
            if len(pristine_entries(manifest, baseline, plugin)) != expected:
                raise ValueError(f"Unexpected 0.52.0 pristine file count: {plugin}")


def pristine_root(baseline, plugin):
    folder = BUILTINS_PATH / plugin
    return folder if pristine_scope(baseline) == "plugin-directory" else folder / "dist"


def pristine_dist_name(baseline, name):
    return f"dist/{name}" if pristine_scope(baseline) == "plugin-directory" else name


def pristine_entries(manifest, baseline, plugin):
    entries = [entry for entry in baseline["artifacts"] if entry["pluginId"] == plugin]
    names = {entry["file"] for entry in entries}
    required = {pristine_dist_name(baseline, name) for name in manifest["requiredFiles"]}
    if pristine_scope(baseline) == "plugin-directory":
        required.add("package.json")
    if (not required.issubset(names) or len(names) != len(entries)
            or any(Path(name).is_absolute() or ".." in Path(name).parts
                   or Path(name).as_posix() != name for name in names)):
        raise ValueError(f"Incomplete or duplicate pristine manifest: {plugin}")
    return {entry["file"]: entry for entry in entries}


def verify_directory(manifest, baseline, app, plugin, entries):
    folder = app / pristine_root(baseline, plugin)
    # Validate missing files first so callers retain a precise missing-file error.
    for name, entry in entries.items():
        verify_file(folder / name, entry)
    verify_file_set(folder, set(entries))
    verify_metadata(app / BUILTINS_PATH / plugin / "dist", plugin, manifest)


def verify_baseline(manifest, baseline, app):
    verify_baseline_manifest(manifest, baseline)
    for plugin in PLUGIN_IDS:
        verify_directory(manifest, baseline, app, plugin, pristine_entries(manifest, baseline, plugin))


def verify_installed(manifest, baseline, app):
    overrides = {plugin["pluginId"]: plugin["artifacts"] for plugin in manifest["plugins"]}
    verify_baseline_manifest(manifest, baseline)
    for plugin in PLUGIN_IDS:
        entries = pristine_entries(manifest, baseline, plugin)
        for entry in overrides.get(plugin, []):
            name = pristine_dist_name(baseline, entry["file"])
            if name not in entries:
                raise ValueError(f"Staged artifact absent from pristine file set: {plugin}/{name}")
            entries[name] = entry
        # Baseline plus twelve overrides preserves every untouched file too.
        # Automations has no overrides and must remain entirely pristine.
        verify_directory(manifest, baseline, app, plugin, entries)


def deploy(manifest, baseline, stage, app, backup):
    verify_stage(manifest, stage)
    verify_baseline(manifest, baseline, app)
    backup.mkdir(parents=True, exist_ok=False)
    for entry in baseline["artifacts"]:
        relative = pristine_root(baseline, entry["pluginId"]) / entry["file"]
        destination = backup / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(app / relative, destination)
    verify_baseline(manifest, baseline, backup)
    (backup / "pristine-manifest.json").write_text(json.dumps(baseline, indent=2) + "\n")
    try:
        for plugin in manifest["plugins"]:
            for entry in plugin["artifacts"]:
                shutil.copy2(stage / plugin["pluginId"] / entry["file"], app / plugin["installedPath"] / entry["file"])
        verify_installed(manifest, baseline, app)
    except BaseException:
        for entry in baseline["artifacts"]:
            relative = pristine_root(baseline, entry["pluginId"]) / entry["file"]
            shutil.copy2(backup / relative, app / relative)
        verify_baseline(manifest, baseline, app)
        print("Copy/readback failed; pristine artifacts restored and verified")
        raise
    print(f"Copied exact verified stage; installed readback passed; backup: {backup}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--stage-root", type=Path)
    parser.add_argument("--app-root", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--verify-installed", action="store_true")
    mode.add_argument("--deploy", action="store_true")
    parser.add_argument("--backup-root", type=Path)
    args = parser.parse_args()
    manifest = read_json(args.manifest)
    baseline = read_json(args.manifest.parent / manifest["rollbackManifest"])
    stage = args.stage_root or Path(manifest["stageRoot"])
    app = args.app_root or Path(manifest["appRoot"])
    verify_stage(manifest, stage)
    if args.deploy:
        if args.backup_root is None:
            parser.error("--deploy requires an unused --backup-root")
        deploy(manifest, baseline, stage, app, args.backup_root)
    elif args.verify_installed:
        verify_installed(manifest, baseline, app)
        print("Installed readback matches every accepted stage artifact; Automations pristine")
    else:
        verify_baseline(manifest, baseline, app)
        print("All stage and pristine installed files, sizes, hashes and metadata verified")


if __name__ == "__main__":
    main()
