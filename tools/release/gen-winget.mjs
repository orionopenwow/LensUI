// Writes the three winget manifests (version, defaultLocale, installer) for one release, from the
// installer's served file name and SHA256 (docs/RELEASING.md "winget"). release.yml runs it after
// SHA256SUMS.txt is written and attaches the files to the draft release; they are then submitted
// to microsoft/winget-pkgs by hand (`wingetcreate submit`), which needs a person's GitHub account.
//
//   node tools/release/gen-winget.mjs <version> <release-dir> [repo]
//
// The pure builder is exported for src/__tests__/wingetManifest.test.ts.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export const PACKAGE_ID = "OrionOpenWOW.LensDesktop";
const MANIFEST_VERSION = "1.6.0";
const SCHEMA = (kind) => `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${kind}.${MANIFEST_VERSION}.schema.json`;

/** Quotes a YAML scalar when it needs it. */
const q = (s) => (/^[\w .,/:()+-]+$/.test(s) && !/^[\d.]+$/.test(s) && !/: /.test(s) ? s : JSON.stringify(String(s)));

/** Finds the NSIS installer and its SHA256 in a SHA256SUMS.txt body. */
export function findInstaller(sums) {
  for (const line of sums.split(/\r?\n/)) {
    const m = line.trim().match(/^([0-9a-fA-F]{64})\s+\*?(.+_x64-setup\.exe)$/);
    if (m) return { sha256: m[1].toUpperCase(), file: m[2] };
  }
  return null;
}

/** The three manifests as { fileName: text }. */
export function buildManifests({ version, file, sha256, repo = "orionopenwow/LensUI" }) {
  if (!/^\d+\.\d+\.\d+([-.][\w.]+)?$/.test(version)) throw new Error(`not a version: ${version}`);
  if (!/^[0-9A-F]{64}$/.test(sha256)) throw new Error(`not a SHA256: ${sha256}`);
  if (/\s/.test(file)) throw new Error(`"${file}" has a space; GitHub serves it under another name`);
  const url = `https://github.com/${repo}/releases/download/v${version}/${encodeURIComponent(file)}`;
  const head = [`PackageIdentifier: ${PACKAGE_ID}`, `PackageVersion: ${version}`];
  const tail = [`ManifestVersion: ${MANIFEST_VERSION}`, ""];
  return {
    [`${PACKAGE_ID}.yaml`]: [SCHEMA("version"), ...head, "DefaultLocale: en-US", "ManifestType: version", ...tail].join("\n"),
    [`${PACKAGE_ID}.locale.en-US.yaml`]: [
      SCHEMA("defaultLocale"),
      ...head,
      "PackageLocale: en-US",
      "Publisher: Lens contributors",
      `PublisherUrl: https://github.com/${repo.split("/")[0]}`,
      `PublisherSupportUrl: https://github.com/${repo}/issues`,
      `PrivacyUrl: https://github.com/${repo}/blob/main/PRIVACY.md`,
      "PackageName: Lens Desktop",
      `PackageUrl: https://github.com/${repo}`,
      "License: MIT",
      `LicenseUrl: https://github.com/${repo}/blob/main/LICENSE`,
      "Copyright: MIT (c) 2026 Lens contributors",
      `ShortDescription: ${q("A calm, themeable desktop for Windows 10 and 11: Dock, Top Bar, Launcher and themes, with AI that is off until you turn it on.")}`,
      "Moniker: lens",
      "Tags:",
      "- desktop",
      "- dock",
      "- launcher",
      "- shell",
      "- themes",
      `ReleaseNotesUrl: https://github.com/${repo}/releases/tag/v${version}`,
      "ManifestType: defaultLocale",
      ...tail,
    ].join("\n"),
    [`${PACKAGE_ID}.installer.yaml`]: [
      SCHEMA("installer"),
      ...head,
      "InstallerType: nullsoft",
      "Scope: user",
      "InstallModes:",
      "- interactive",
      "- silent",
      "UpgradeBehavior: install",
      "Dependencies:",
      "  PackageDependencies:",
      "  - PackageIdentifier: Microsoft.EdgeWebView2Runtime",
      "Installers:",
      "- Architecture: x64",
      `  InstallerUrl: ${url}`,
      `  InstallerSha256: ${sha256}`,
      "ManifestType: installer",
      ...tail,
    ].join("\n"),
  };
}

if (import.meta.main ?? process.argv[1]?.endsWith("gen-winget.mjs")) {
  const [version, dir, repo] = process.argv.slice(2);
  if (!version || !dir) {
    console.error("usage: node tools/release/gen-winget.mjs <version> <release-dir> [repo]");
    process.exit(2);
  }
  const sumsPath = join(dir, "SHA256SUMS.txt");
  if (!existsSync(sumsPath)) throw new Error(`${sumsPath} not found`);
  const found = findInstaller(readFileSync(sumsPath, "utf8"));
  if (!found) throw new Error(`no *_x64-setup.exe in ${sumsPath}`);
  for (const [name, text] of Object.entries(buildManifests({ version, ...found, repo }))) {
    writeFileSync(join(dir, `winget-${name}`), text);
    console.log(`[winget] wrote winget-${name}`);
  }
}
