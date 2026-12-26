import test from "node:test";
import assert from "node:assert/strict";
import { checkRelease } from "../scripts/check-release.mjs";

const sha = "a".repeat(40);
const other = "b".repeat(40);
const build = { repo: "owner/project", branch: "main", sha, head: sha };
const jobs = [
  "Node unit tests", "Semgrep OSS scan", "Analyze (actions)", "Analyze (javascript-typescript)", "Scorecard analysis",
].map(name => ({ name, app: { id: 15368 }, head_sha: sha, status: "completed", conclusion: "success" }));
const checks = runs => ({ total_count: runs.length, check_runs: runs });

test("release waits for the exact commit, ignores Workers Builds and rechecks main", async () => {
  let polls = 0, waits = 0, refs = 0;
  await checkRelease(build, async path => {
    if (path === "owner/project/git/ref/heads/main") {
      refs++;
      return { object: { sha } };
    }
    assert.ok(path.startsWith(`owner/project/commits/${sha}/check-runs?`));
    const runs = [...jobs, { name: "Workers Builds", status: "in_progress" }];
    if (!polls++) runs[0] = { ...jobs[0], status: "in_progress", conclusion: null };
    return checks(runs);
  }, async () => waits++);
  assert.deepEqual({ polls, waits, refs }, { polls: 2, waits: 1, refs: 1 });
});

test("release rejects failed, skipped or cancelled jobs", async () => {
  for (const conclusion of ["failure", "cancelled", "skipped", "neutral", "timed_out"]) {
    const runs = jobs.map(job => job.name === "Semgrep OSS scan" ? { ...job, conclusion } : job);
    await assert.rejects(checkRelease(build, async () => checks(runs)), /Semgrep OSS scan ended/);
  }
});

test("missing jobs and lookalikes for another commit or app never satisfy the release", async t => {
  t.mock.method(console, "log", () => {});
  for (const missing of jobs) {
    const runs = jobs.filter(job => job !== missing);
    runs.push({ ...missing, head_sha: other }, { ...missing, app: { id: 1 } });
    await assert.rejects(checkRelease(build, async () => checks(runs), async () => {}), /Timed out/);
  }
});

test("release rejects a different branch, mismatched checkout or superseded build", async () => {
  for (const change of [{ branch: "feature" }, { head: other }, { sha: undefined }]) {
    await assert.rejects(checkRelease({ ...build, ...change }, assert.fail), /matching/);
  }
  await assert.rejects(checkRelease(build, async path =>
    path.includes("check-runs") ? checks(jobs) : { object: { sha: other } }), /main has moved/);
});

test("release blocks on unavailable or incomplete GitHub results", async () => {
  await assert.rejects(checkRelease(build, async () => { throw new Error("offline"); }), /offline/);
  await assert.rejects(checkRelease(build, async () => ({ ...checks(jobs), total_count: 101 })), /Incomplete/);
});
