# Developer Onboarding

## What this package is

`libclaw` is a TypeScript library for building personal AI assistants. It is published to two registries:

| Registry | Package name         | Config       |
|----------|----------------------|--------------|
| npm      | `libclaw`            | `package.json` |
| JSR      | `@aoberoi/libclaw`   | `deno.json`  |

The CLI is intentionally out of scope for now. See `dev-docs/cli-distribution-research.md` for deferred research on that front.

---

## Key decisions

**TypeScript source is shipped as-is — no compiled JS.**
Runtimes strip types at execution time. This works because all target runtimes handle TypeScript natively or via their toolchain:

| Runtime              | How TS is handled                              |
|----------------------|------------------------------------------------|
| Node.js 24+          | Native type stripping (stable in Node 24)      |
| Deno                 | Native TypeScript compilation                  |
| Bun                  | Native type stripping                          |
| Cloudflare Workers   | `wrangler` uses esbuild to transpile on deploy |

**`tsc` is only used to emit `.d.ts` declaration files for npm consumers** — it never produces `.js`. JSR gets raw TypeScript and generates its own declarations.

**ESM only.** `"type": "module"` in `package.json`. No CommonJS output.

**`deno.json` is the source of truth for the version.** See the versioning workflow below.

---

## Project structure

```
src/
  mod.ts              Main library entry point — all public exports go here
scripts/
  version.ts          Version bumping script (Deno)
dev-docs/             Developer-facing documentation (not published)
deno.json             JSR config + Deno tasks + import map
package.json          npm config
tsconfig.json         TypeScript config (declaration-only emit)
deno.lock             Pinned Deno dependency hashes — commit this
```

---

## Development

No install step needed. Deno manages all dev tooling, including TypeScript.

Type-check:

```sh
deno task typecheck
```

This should pass before opening a PR.

### TypeScript constraints

`isolatedDeclarations: true` is enforced. This means **all exported values must have explicit type annotations** — TypeScript will error if it can't determine a type without cross-file inference. This is intentional: it enables fast declaration generation by JSR and other tools without needing a full type-checker pass.

---

## Versioning

`deno.json` is the version source of truth. Use the Deno task to bump — it updates both config files, then commits and tags atomically:

```sh
deno task version patch    # 0.1.0 → 0.1.1
deno task version minor    # 0.1.0 → 0.2.0
deno task version major    # 0.1.0 → 1.0.0
```

This will:
1. Increment the version in `deno.json`
2. Sync it to `package.json`
3. Run `git commit -m "v<new>"` and `git tag v<new>`

Do not edit the `version` field in `package.json` directly — it will be overwritten on the next version bump.

---

## Publishing

Publish to **npm**:

```sh
npm publish
```

`prepublishOnly` runs automatically: it type-checks, then runs `tsc` to emit `.d.ts` files into `dist/` for TypeScript consumers. The `dist/` directory is generated at publish time and is not committed to git.

Publish to **JSR**:

```sh
deno publish
```

No build step. JSR receives the TypeScript source directly and generates declarations for consumers on its own.

**Both registries must be published separately after each release.** There is no combined publish script — run them in sequence after bumping the version.
