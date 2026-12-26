// Workers Builds runs this immediately before deploying the checked-out main commit.
// Only public GitHub data is read. No repository token is needed in the build.
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const ACTIONS_APP = 15368;
const REQUIRED = [
  "Node unit tests",
  "Semgrep OSS scan",
  "Analyze (actions)",
  "Analyze (javascript-typescript)",
  "Scorecard analysis",
];

async function github(path) {
  const response = await fetch(`https://api.github.com/repos/${path}`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "RideCheck-Workers-Builds" },
    signal: AbortSignal.timeout(15_000),
    redirect: "error",
  });
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}. Deployment blocked.`);
  return response.json();
}

export async function checkRelease({ repo, branch, sha, head }, read = github, wait = sleep) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || branch !== "main" || !/^[a-f0-9]{40}$/.test(sha) || sha !== head) {
    throw new Error("Expected a checked-out main commit matching the Workers Builds SHA.");
  }

  // Never wait on the Workers Builds check itself. Missing jobs (including skipped
  // workflows) expire after ten minutes and can never count as a successful run.
  const deadline = Date.now() + 600_000;
  for (let attempt = 0; attempt <= 24; attempt++) {
    const data = await read(`${repo}/commits/${sha}/check-runs?app_id=${ACTIONS_APP}&filter=latest&per_page=100`);
    if (data.total_count !== data.check_runs.length) throw new Error("Incomplete check results.");
    const pending = [];
    for (const name of REQUIRED) {
      const runs = data.check_runs.filter(run =>
        run.name === name && run.app?.id === ACTIONS_APP && run.head_sha === sha);
      const failed = runs.find(run => run.status === "completed" && run.conclusion !== "success");
      if (failed) throw new Error(`${name} ended with ${failed.conclusion}. Deployment blocked.`);
      if (!runs.length || runs.some(run => run.status !== "completed")) pending.push(name);
    }
    if (!pending.length) {
      const ref = await read(`${repo}/git/ref/heads/main`);
      if (ref.object?.sha !== sha) throw new Error("main has moved. Deployment blocked.");
      console.log(`All required GitHub checks passed for ${sha}.`);
      return;
    }
    if (attempt === 24 || Date.now() + 25_000 > deadline) {
      throw new Error(`Timed out waiting for ${pending.join(", ")}.`);
    }
    console.log(`Waiting for ${pending.join(", ")}.`);
    await wait(25_000);
  }
}

if (import.meta.main === undefined) throw new Error("Use Node.js 24 to verify a release.");
if (import.meta.main) {
  await checkRelease({
    repo: process.argv[2],
    branch: process.env.WORKERS_CI_BRANCH,
    sha: process.env.WORKERS_CI_COMMIT_SHA,
    head: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  });
}
