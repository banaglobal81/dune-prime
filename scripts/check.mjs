// `npm run check`: every root check, quiet when it passes.
// typecheck, lint and test run together; build runs after them because it and
// `next typegen` write to the same `.next` folders.
import { exec } from "node:child_process";

const MAX_LINES = 80;

function run(name) {
  const start = Date.now();
  return new Promise((resolve) => {
    exec(`npm run ${name}`, { maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) => {
      const seconds = ((Date.now() - start) / 1000).toFixed(1);
      console.log(`${error ? "FAIL" : "ok"} ${name} ${seconds}s`);
      if (error) console.log(`${stdout}${stderr}`.trim().split("\n").slice(-MAX_LINES).join("\n"));
      resolve(!error);
    });
  });
}

const passed = await Promise.all(["typecheck", "lint", "test"].map(run));
if (passed.includes(false) || !(await run("build"))) process.exitCode = 1;
