// Bumps the version in deno.json, syncs to package.json, then creates a git commit and tag.
// Usage: deno task version <patch|minor|major>
import { format, increment, parse } from "jsr:@std/semver@^1.0.0";

type ReleaseType = "patch" | "minor" | "major";

const releaseType = Deno.args[0] as ReleaseType;
if (!["patch", "minor", "major"].includes(releaseType)) {
  console.error("Usage: deno task version <patch|minor|major>");
  Deno.exit(1);
}

// Abort if there are uncommitted changes
const gitStatus = await new Deno.Command("git", {
  args: ["status", "--porcelain"],
  stdout: "piped",
  stderr: "inherit",
}).output();
if (new TextDecoder().decode(gitStatus.stdout).trim() !== "") {
  console.error("Error: Uncommitted changes detected. Please commit or stash them before bumping the version.");
  Deno.exit(1);
}

// Bump version
const denoConfig = JSON.parse(await Deno.readTextFile("deno.json"));
const bumped = increment(parse(denoConfig.version), releaseType);
if (!bumped) {
  console.error(`Could not increment version: ${denoConfig.version}`);
  Deno.exit(1);
}
const newVersion = format(bumped);

// Write deno.json
denoConfig.version = newVersion;
await Deno.writeTextFile("deno.json", JSON.stringify(denoConfig, null, 2) + "\n");

// Sync to package.json
const pkg = JSON.parse(await Deno.readTextFile("package.json"));
pkg.version = newVersion;
await Deno.writeTextFile("package.json", JSON.stringify(pkg, null, 2) + "\n");

// Sync to src/mod.ts
const mod = await Deno.readTextFile("src/mod.ts");
const updatedMod = mod.replace(
  /^export const version = ".*";$/m,
  `export const version = "${newVersion}";`,
);
await Deno.writeTextFile("src/mod.ts", updatedMod);

// Git commit + tag
const run = (cmd: string, args: string[]) =>
  new Deno.Command(cmd, { args, stdout: "inherit", stderr: "inherit" }).output();

await run("git", ["add", "deno.json", "package.json", "src/mod.ts"]);
await run("git", ["commit", "-m", `v${newVersion}`]);
await run("git", ["tag", `v${newVersion}`]);

console.log(`\nBumped to v${newVersion}`);
