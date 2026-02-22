# Dependency Strategy

This document captures decisions and trade-offs around dependencies, registries, and build
steps for a library published to both npm and JSR.

---

## The two registries

| Registry | Package name       | Who uses it                         |
|----------|--------------------|-------------------------------------|
| npm      | `libclaw`          | Node.js, Bun, Cloudflare Workers    |
| JSR      | `@aoberoi/libclaw` | Deno, and anyone via `jsr:` imports |

They are published independently. Both must be published after each release.

---

## How runtime dependencies work across registries

The approach depends on where the dependency lives.

### Node built-ins (`node:fs`, `node:path`, …)

Use them freely. Both Deno and Node understand the `node:` prefix natively. No entry in
`deno.json` imports or `package.json` dependencies needed.

### npm packages

Use **bare specifiers** in source — never `npm:` specifiers. The `npm:` prefix is
Deno-specific and will break Node consumers importing your library.

```ts
// ✅ correct — bare specifier works for both runtimes
import { something } from "some-package";

// ❌ wrong — npm: prefix breaks Node consumers
import { something } from "npm:some-package";
```

Declare the dependency in **both** places:

```jsonc
// deno.json — maps bare specifier to the npm registry via Deno
"imports": {
  "some-package": "npm:some-package@^1.0.0"
}
```

```jsonc
// package.json — lets npm install it into node_modules for Node consumers
"dependencies": {
  "some-package": "^1.0.0"
}
```

`npm install` is required for Node consumers (and for local Node-based development) when
runtime npm dependencies are present.

### JSR packages

JSR packages work cleanly in Deno via `jsr:` specifiers. For npm consumers, JSR
auto-publishes every package to npm under a `@jsr/` scope, flattening the slash with `__`:

```
jsr:@std/semver  →  npm package @jsr/std__semver
jsr:@scope/name  →  npm package @jsr/scope__name
```

To make a JSR dependency work on both registries, use its `@jsr/` npm name as the bare
specifier in source, then map it back to the canonical `jsr:` specifier in `deno.json`:

```ts
// source — uses the @jsr/ npm-compatible name
import { parse } from "@jsr/std__semver";
```

```jsonc
// deno.json — Deno resolves @jsr/std__semver → jsr:@std/semver
"imports": {
  "@jsr/std__semver": "jsr:@std/semver@^1.0.0"
}
```

```jsonc
// package.json — npm installs it from the @jsr/ scope for Node consumers
"dependencies": {
  "@jsr/std__semver": "^1.0.0"
}
```

This works, but the `@jsr/scope__name` convention is awkward to read in source. Prefer
JSR packages from registries that provide a clean npm name (e.g. `@std/semver` has
`@jsr/std__semver`) and evaluate readability on a case-by-case basis.

---

## Declaration files and `tsc`

JSR generates `.d.ts` declaration files from TypeScript source automatically, server-side.
The locally-generated `dist/` folder has nothing to do with JSR consumers.

`tsc` exists solely to produce `.d.ts` files for **npm TypeScript consumers**. The
`"types"` export condition in `package.json` points to these files:

```jsonc
// package.json
"exports": {
  ".": {
    "types": "./dist/mod.d.ts",   // ← for TypeScript consumers on npm
    "import": "./src/mod.ts"      // ← raw source for runtimes
  }
}
```

An alternative would be to point `"types"` directly at `"./src/mod.ts"`, eliminating `tsc`
entirely. This was considered and rejected: it works for consumers using
`moduleResolution: "bundler"` (Vite, esbuild, etc.) but breaks consumers using
`moduleResolution: "nodenext"` or `"node16"`, which is the correct setting for Node-native
TypeScript projects. Generating proper `.d.ts` files supports all TypeScript consumers
regardless of their configuration.

`tsc` is managed as a Deno dev tool (no `npm install` required). See **Dev tooling
dependencies** below.

---

## Dev tooling dependencies

Dev tooling (TypeScript, linters, test runners) is managed by Deno and never appears in
`package.json`. Deno downloads and caches dev tools from npm on first use; subsequent runs
use the local cache. `npm install` is not required for development.

Example — TypeScript is invoked as a Deno task:

```jsonc
// deno.json
"tasks": {
  "build": "deno run -A npm:typescript@^5.5.0/bin/tsc"
}
```

Deno pins the resolved version in `deno.lock`. Commit `deno.lock` to ensure reproducible
builds across machines.

---

## When the "no build step" approach breaks down

Shipping raw TypeScript source to npm (no compiled JS) works cleanly when the library has
**no runtime dependencies**, or only `node:` built-ins. As runtime dependencies accumulate,
especially JSR packages with the `@jsr/` naming convention, a build step for npm becomes
worth revisiting.

Specifically, consider adding a bundling step (e.g. `esbuild`) for the npm publish if:

- Runtime JSR dependencies make source imports look noisy or confusing
- You want npm consumers to receive a single bundled JS file with no transitive deps
- The dual-maintenance of `deno.json` imports + `package.json` dependencies grows unwieldy

A bundling step would not affect the JSR publish — JSR always receives TypeScript source
directly, regardless of what npm gets.

See `dev-docs/cli-distribution-research.md` for related research on bundling strategies.
