import { describe, expect, test } from "bun:test";

const { buildManifests, findInstaller, PACKAGE_ID } = await import("../../tools/release/gen-winget.mjs");

const SHA = "0D2ECA299C248F965BD0341BCB219DB4B433C7F0C0CE2200D4DF85765E8156A9";

describe("winget manifests (tools/release/gen-winget.mjs)", () => {
  test("finds the NSIS installer in SHA256SUMS.txt, not the MSI", () => {
    const sums = `${SHA.toLowerCase()}  Lens.UI_0.6.0_x64_en-US.msi\n${SHA.toLowerCase()}  Lens.UI_0.6.0_x64-setup.exe\n`;
    expect(findInstaller(sums)).toEqual({ sha256: SHA, file: "Lens.UI_0.6.0_x64-setup.exe" });
    expect(findInstaller("nothing here")).toBeNull();
  });

  test("writes version, locale and installer manifests that agree", () => {
    const m = buildManifests({ version: "0.6.0", file: "Lens.UI_0.6.0_x64-setup.exe", sha256: SHA });
    const names = Object.keys(m);
    expect(names).toEqual([`${PACKAGE_ID}.yaml`, `${PACKAGE_ID}.locale.en-US.yaml`, `${PACKAGE_ID}.installer.yaml`]);
    for (const text of Object.values(m) as string[]) {
      expect(text).toContain(`PackageIdentifier: ${PACKAGE_ID}`);
      expect(text).toContain("PackageVersion: 0.6.0");
      expect(text).toContain("ManifestVersion: 1.6.0");
    }
    const inst = m[`${PACKAGE_ID}.installer.yaml`];
    expect(inst).toContain("InstallerUrl: https://github.com/orionopenwow/LensUI/releases/download/v0.6.0/Lens.UI_0.6.0_x64-setup.exe");
    expect(inst).toContain(`InstallerSha256: ${SHA}`);
    expect(inst).toContain("InstallerType: nullsoft");
    expect(inst).toContain("Scope: user");
  });

  test("refuses a file name GitHub would rename, and bad input", () => {
    expect(() => buildManifests({ version: "0.6.0", file: "Lens UI_0.6.0_x64-setup.exe", sha256: SHA })).toThrow();
    expect(() => buildManifests({ version: "v0.6", file: "a_x64-setup.exe", sha256: SHA })).toThrow();
    expect(() => buildManifests({ version: "0.6.0", file: "a_x64-setup.exe", sha256: "abc" })).toThrow();
  });
});
