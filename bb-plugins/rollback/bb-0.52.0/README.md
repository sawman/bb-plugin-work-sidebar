# BB 0.52.0 pristine rollback

The [manifest](manifest.json) pins 33 files across the complete Questions,
Tasks, and Automations plugin directories. All files match the cached ARM64
update ZIP byte-for-byte, as does the top-level app package. The ZIP SHA-512
matches the local updater metadata. A strict deep code-signature verification
passed on the installed app. These checks establish local release parity.
They do not provide independently authenticated source-to-binary attestation.

Each archive contains paths relative to its plugin directory. Preserve the
directory layout when preparing a verified rollback tree. The deployed
versions must be BB 0.52.0 and SDK 0.6.255. Use the
[deployment recipe](../../../docs/compatibility/bb-0.52.0/DEPLOYMENT-READY.md#rollback)
and its Questions disposal gate for any restore or reload. Restoring files
cannot recover an interrupted form or an in-memory ACP queue.
