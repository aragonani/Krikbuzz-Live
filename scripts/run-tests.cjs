const { readdirSync } = require("node:fs");
const { join } = require("node:path");
const { spawnSync } = require("node:child_process");

function findTests(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return findTests(path);
    return entry.isFile() && /\.(test|spec)\.ts$/.test(entry.name) ? [path] : [];
  });
}

const tests = findTests("src");
if (tests.length === 0) {
  console.error("No tests found in src");
  process.exit(1);
}
const result = spawnSync(process.execPath, ["--import", "tsx", "--test", ...tests], {
  stdio: "inherit",
});
if (result.error) console.error(result.error);
process.exit(result.status ?? 1);
