import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { assertBrowserRuntimeBoundary } from "./import-graph";

const repositoryRoot = resolve(fileURLToPath(import.meta.url), "../../..");
const packageJson = JSON.parse(readFileSync(resolve(repositoryRoot, "package.json"), "utf8")) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: Record<string, string>;
};
const packageLock = JSON.parse(readFileSync(resolve(repositoryRoot, "package-lock.json"), "utf8")) as {
  packages: Record<string, { version?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string>; engines?: Record<string, string> }>;
};
const rootLockPackage = packageLock.packages[""]!;

const hostShims = {
  "@pierre/diffs": "1.7.2",
  "@radix-ui/react-alert-dialog": "1.2.2",
  "@radix-ui/react-context-menu": "2.4.2",
  "@radix-ui/react-dialog": "1.3.2",
  "@radix-ui/react-dropdown-menu": "2.2.2",
  "@radix-ui/react-hover-card": "1.2.2",
  "@radix-ui/react-menubar": "1.2.2",
  "@radix-ui/react-navigation-menu": "1.4.2",
  "@radix-ui/react-popover": "1.3.2",
  "@radix-ui/react-select": "2.4.2",
  "@radix-ui/react-tooltip": "1.4.2",
  "class-variance-authority": "0.7.1",
  clsx: "2.1.1",
  sonner: "2.0.8",
  "tailwind-merge": "3.7.3",
  vaul: "1.1.2",
  react: "19.3.1",
  "react-dom": "19.3.1",
} as const;

describe("R1 package and compile boundary", () => {
  it("pins the SDK and keeps host shims out of the plugin bundle", () => {
    expect(packageJson.engines?.bb).toBe(">=0.52.0");
    expect(packageJson.engines?.bbPluginSdk).toBe(">=0.6.255");
    expect(packageJson.devDependencies?.["@get-bb/plugin-sdk"]).toBe("0.6.255");
    expect(packageJson.dependencies?.["@get-bb/plugin-sdk"]).toBeUndefined();
    expect(rootLockPackage.engines).toEqual(packageJson.engines);

    for (const [name, version] of Object.entries(hostShims)) {
      const specifier = name === "react" || name === "react-dom" ? version
        : name === "@pierre/diffs" ? `~${version}` : `^${version}`;
      expect(packageJson.devDependencies?.[name], `${name} must use the host's required devDependency specifier`).toBe(specifier);
      expect(packageJson.dependencies?.[name], `${name} must not be bundled`).toBeUndefined();
      expect(rootLockPackage.devDependencies?.[name]).toBe(specifier);
      expect(rootLockPackage.dependencies?.[name]).toBeUndefined();
      expect(packageLock.packages[`node_modules/${name}`]?.version).toBe(version);
    }

    expect(packageJson.devDependencies?.react).toBe("19.3.1");
    expect(packageJson.dependencies?.react).toBeUndefined();
    expect(packageJson.devDependencies?.["react-dom"]).toBe("19.3.1");
    expect(packageJson.dependencies?.["react-dom"]).toBeUndefined();
    expect(packageJson.devDependencies?.["@testing-library/react"]).toBeDefined();
    expect(packageJson.devDependencies?.["better-sqlite3"]).toBeDefined();
    expect(packageJson.devDependencies?.["jsdom"]).toBeDefined();
    expect(packageJson.devDependencies?.["axe-core"]).toBe("^4.13.0");
    expect(packageJson.devDependencies?.["vitest-axe"]).toBe("^0.1.0");
    expect(packageJson.dependencies?.["@tanstack/react-query"]).toBe("^5.108.4");
    expect(packageLock.packages["node_modules/@tanstack/react-query"]?.version).toBe("5.108.4");
    expect(packageLock.packages["node_modules/@tanstack/query-core"]?.version).toBe("5.108.4");
    expect(packageLock.packages["node_modules/@get-bb/plugin-sdk/node_modules/@tanstack/react-query"]).toBeUndefined();
    expect(packageLock.packages["node_modules/@get-bb/plugin-sdk/node_modules/@tanstack/query-core"]).toBeUndefined();
    expect(packageLock.packages["node_modules/@get-bb/plugin-sdk/node_modules/zod"]).toBeUndefined();
    expect(packageJson.dependencies?.zustand).toBeDefined();
    expect(packageJson.dependencies?.zod).toBe("4.6.7");
    expect(packageLock.packages["node_modules/zod"]?.version).toBe("4.6.7");
    expect(packageJson.devDependencies?.["@types/react"]).toBe("19.3.3");
    expect(packageJson.devDependencies?.["@types/react-dom"]).toBe("19.3.0");
    expect(packageLock.packages["node_modules/@types/react"]?.version).toBe("19.3.3");
    expect(packageLock.packages["node_modules/@types/react-dom"]?.version).toBe("19.3.0");
    expect(packageJson.devDependencies?.["@tanstack/react-query"]).toBeUndefined();
    expect(packageJson.devDependencies?.zustand).toBeUndefined();

    expect(rootLockPackage.devDependencies?.["@get-bb/plugin-sdk"]).toBe(packageJson.devDependencies?.["@get-bb/plugin-sdk"]);
    expect(packageLock.packages["node_modules/@get-bb/plugin-sdk"]?.version)
      .toBe(packageJson.devDependencies?.["@get-bb/plugin-sdk"]);
    expect(rootLockPackage.dependencies?.["@tanstack/react-query"]).toBe(packageJson.dependencies?.["@tanstack/react-query"]);
    expect(rootLockPackage.dependencies?.zustand).toBe(packageJson.dependencies?.zustand);
    expect(packageJson.dependencies?.["react-diff-view"]).toBeUndefined();
    expect(rootLockPackage.dependencies?.["react-diff-view"]).toBeUndefined();
  });

  it("includes nested source and test TypeScript files", () => {
    const tsconfig = JSON.parse(readFileSync(resolve(repositoryRoot, "tsconfig.json"), "utf8")) as {
      include?: string[];
    };

    expect(tsconfig.include).toEqual(expect.arrayContaining(["**/*.ts", "**/*.tsx"]));
    expect(existsSync(resolve(repositoryRoot, "tests/architecture/package-contract.test.ts"))).toBe(true);
    expect(existsSync(resolve(repositoryRoot, "tests/fixtures/nested/type-error.ts"))).toBe(true);
  });

  it("proves the nested type-error fixture is rejected by TypeScript", () => {
    const fixture = resolve(repositoryRoot, "tests/fixtures/nested/type-error.ts");
    const result = spawnSync(process.platform === "win32" ? "tsc.cmd" : "tsc", [
      "--noEmit",
      "--strict",
      "--target",
      "ES2022",
      fixture,
    ], { encoding: "utf8" });

    expect(result.status).not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain("Type 'number' is not assignable to type 'string'");
  });

  it("keeps the app runtime graph browser-safe", () => {
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "app.tsx"))).not.toThrow();
  });

  it("rejects root SDK, Node, and server imports from browser graphs", () => {
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "tests/fixtures/nested/browser-root-sdk.ts")))
      .toThrow("@get-bb/plugin-sdk");
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "tests/fixtures/nested/browser-node.ts")))
      .toThrow("node:fs");
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "tests/fixtures/nested/browser-bare-node.ts")))
      .toThrow("fs");
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "tests/fixtures/nested/browser-server.ts")))
      .toThrow("server module");
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "tests/fixtures/nested/browser-server-directory.ts")))
      .toThrow("server module");
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "tests/fixtures/nested/browser-mixed-server.ts")))
      .toThrow("server module");
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "tests/fixtures/nested/browser-server-lifecycle.ts")))
      .toThrow("server module");
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "tests/fixtures/nested/browser-server-feature.ts")))
      .toThrow("server module");
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "tests/fixtures/nested/browser-feature-server.ts")))
      .toThrow("server module");
  });

  it("allows type-only contract and server imports", () => {
    expect(() => assertBrowserRuntimeBoundary(resolve(repositoryRoot, "tests/fixtures/nested/browser-type-only.ts")))
      .not.toThrow();
  });

});
