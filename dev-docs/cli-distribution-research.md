# CLI Distribution Research

> Decision deferred. libclaw currently ships as a library only. This doc captures research
> for when CLI distribution is revisited.

## The Decision

When adding a CLI to a package published on both npm and JSR, there are two main approaches:

### Option 1 — Standalone binary via `deno compile`

`deno compile` takes a TypeScript entry point and outputs a self-contained native executable
that bundles the Deno runtime + your code. You produce one binary per target platform:

```
libclaw-darwin-arm64      # macOS Apple Silicon
libclaw-darwin-x64        # macOS Intel
libclaw-linux-arm64       # Linux ARM
libclaw-linux-x64         # Linux x64
libclaw-win32-x64.exe     # Windows
```

#### npm distribution via per-platform optionalDependencies

This is the same pattern used by `esbuild`, `@biomejs/biome`, and `oxc`.

1. **Each binary is its own tiny npm package**, with `os` + `cpu` fields in `package.json`
   that signal which platform it targets:

   ```json
   // @ankur/libclaw-darwin-arm64/package.json
   { "os": ["darwin"], "cpu": ["arm64"] }
   ```

2. **The main package lists all platform packages as `optionalDependencies`:**

   ```json
   {
     "optionalDependencies": {
       "@ankur/libclaw-darwin-arm64": "1.0.0",
       "@ankur/libclaw-darwin-x64":   "1.0.0",
       "@ankur/libclaw-linux-arm64":  "1.0.0",
       "@ankur/libclaw-linux-x64":    "1.0.0",
       "@ankur/libclaw-win32-x64":    "1.0.0"
     }
   }
   ```

   npm/pnpm/yarn only downloads the package matching the current machine's `os`+`cpu`.
   The rest are silently skipped.

3. **A tiny JS shim** (the actual `bin` entry) finds and executes the right binary:

   ```js
   // bin/run.js
   import { execFileSync } from "node:child_process";
   import { join } from "node:path";

   const platform = `${process.platform}-${process.arch}`;
   const binaryPath = join(
     import.meta.dirname,
     `../../@ankur/libclaw-${platform}/libclaw`
   );

   execFileSync(binaryPath, process.argv.slice(2), { stdio: "inherit" });
   ```

#### JSR distribution

JSR is a module registry, not a binary registry. For JSR users (Deno), the CLI would be
exposed as a module entry point that users run with:

```sh
deno run jsr:@ankur/libclaw/cli --help
# or install globally:
deno install jsr:@ankur/libclaw/cli
```

No `deno compile` step needed for JSR consumers — they run the TypeScript directly.

---

### Option 2 — Compiled JS script (runs on Node.js)

`tsc` compiles the TypeScript CLI entry point to a `.js` file. The `bin` entry in
`package.json` points to this file, which Node executes directly.

```json
{ "bin": { "libclaw": "./dist/cli.js" } }
```

No platform-specific packages needed. One package, one file.

---

## Trade-off Summary

|                        | Standalone binary (`deno compile`) | Compiled JS script (tsc → Node) |
|------------------------|------------------------------------|---------------------------------|
| Startup speed          | Very fast (native binary)          | Slower (Node.js startup)        |
| Binary size            | ~50–100MB per platform (Deno runtime bundled) | Tiny (just JS)         |
| Distribution complexity| High (5+ packages per release)     | Low (1 package)                 |
| Runtime dependency     | None (fully self-contained)        | Requires Node.js                |
| JSR / Deno support     | Run TS directly via `deno install` | Same                            |

### Key consideration on binary size

The major downside of `deno compile` vs. native tools like esbuild (Go) or ripgrep (Rust)
is binary size. esbuild binaries are ~5MB. A `deno compile` binary will be **~50–100MB**
because it embeds the full Deno runtime. This significantly increases install time and
disk usage for end users.

If startup performance is critical and binary size is acceptable, `deno compile` is the
right call. If simplicity and small install footprint matter more, compiled JS is sufficient.
