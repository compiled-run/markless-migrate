# A whole-site check on machines you own

`scripts/check-hosts.ts` runs the same `check` as each `check.yml` shard, with the same flags (`scripts/ci-flags.ts check`), on Macs you can ssh to. It hands the routes out to them and then merges the results with the merge job's own steps. Use it when hosted runners would take too long. The first check of all 612 shadcn routes took about 23 minutes a route on a hosted runner, which is 235 runner-hours.

This is tooling for a few extra lanes on machines you own, not a way to make a whole-site check fast. Two Macs under heavy's shared budget give the check about 16 cores, against about 120 vCPUs on 30 hosted runners (see "What was measured").

**The busy-CPU lane must have its host to itself.** It starts two spinning processes per CPU to keep the whole machine busy, so anything else running there (another check, or another planner's job) is slowed too, and so are its timing verdicts. The dispatcher runs the lane apart for that reason (step 4 below). Do not run `check --busy-cpu` by hand on a host that is doing other work.

## Security: nothing listens to GitHub

The repository is public, so a fork's pull request must never run code on these machines. A self-hosted runner would put the machines in reach of any workflow that names their label, including a `pull_request` workflow edited in a fork. Fencing that off needs a runner group limited to chosen workflows, which only an org admin can set up. So there is no runner:

- No GitHub event starts anything. A job runs only when a person runs `check-hosts.ts` in their own shell, on a machine whose ssh key the host already trusts.
- The code a host runs is the commit the person checked out: a `git archive` of the dispatcher's HEAD, or of `--ref <commit>` with this branch's `scripts/check-host.sh` and `deploy/<site>/ci-serve.sh` laid over it. Uncommitted changes are never sent.
- The dispatcher adds no trust between hosts. Hosts never talk to each other, only to the dispatcher machine, over the ssh access that machine already has.

## What it does

1. Copies the commit to `~/check-hosts/<run>/src` on each host. Then, on each host, `scripts/check-host.sh prepare` and `serve`:
   - prepare: `pnpm install --frozen-lockfile` (through heavy) and the Playwright browsers. Restores the original from its public release (`original-<site>-<id>`), checking the manifest id, the fixtures hash and the archive digest; it is kept in `~/.cache/check-hosts/originals/<id>` for later runs. Adds the macOS esbuild and sharp binaries. Downloads the port's build (`--build`).
   - serve: the original on a free port from 4000 and the port from 3000. On a port other than 4000 the original is served from an APFS clone with `localhost:4000` rewritten to that port, because the original's pages name their own origin. Also starts a load log (`tmp/load.log`, copied back as `load-<host>.log`).
2. Plans the jobs as `check.yml`'s plan job does. A layout survey goes first, in slices, unless `--survey` gives one. Routes an earlier run (`--earlier`) timed past three quarters of their limit are checked in parts: explore, replay slices, finish. The rest go in batches of about `--batch-minutes` of earlier-run time, longest first.
3. Each lane of each host takes the next ready job, runs `check-host.sh job` apart from the ssh connection (nohup), and copies its results back. Every check goes through `~/.claude/bin/heavy` on its host (`--cores`, `--gb` per job, `HEAVY_MAX_WAIT=0`), so it shares the machine with other work through the same queue. Each job is sized as a hosted runner: it opens 4 journey sessions at once (`MARKLESS_MIGRATE_JOURNEY_SESSIONS`, which a check otherwise sets to the machine's CPU count, 18 on a mini) and reserves 4 cores (`--cores 4`). On 2026-12-06, four jobs at once on mini-2 with 18 sessions each and 1 core reserved each drove the load to 172, and 7 of 12 routes stopped on old-side page loads.
4. The busy-CPU lane (`--busy-cpu`) runs apart. It keeps every CPU of its machine busy, which on a runner touches only its own check. On a shared host it would also load every other job there, and their timing verdicts with it. So each check job leaves the lane out, and gets a busy job of its own that runs `check --only busy`: the lane alone, on the same template representatives the whole check runs it on, after each one's page load.
   - A busy job runs on a host only when nothing else of the run is running there. It starts only once no other job is ready, so each host empties once, near the end. While it runs, that host's other lanes wait, and other hosts carry on.
   - It reserves heavy's whole processor budget on its host, so heavy also keeps its other jobs off while the lane runs.
   - `check-shards.ts busy-join` then adds the lane to its shard: its differences join each route's (an open one fails the dimension and the route), and a lane stopped by a failed load leaves the route not checked to the end. The join covers the report, the route-by-route progress, and the results kept for reuse, so a kept result never stands for a whole check without its lane.
   - A busy job that does not come back leaves its shard's pages not checked to the end. A checker without `--only busy` (an older `--ref`) runs the lane inside each check, as CI does, and the log says so.
5. On the dispatcher machine: `check-shards.ts merge`, `join-old`, `keep`, `uploaded` and `gate`, as the merge job runs them. The merged report is in `<out>/merged/report.json`. The command exits 0 when every route was checked to the end.

## What each host needs

- macOS, with ssh access from the dispatcher machine by key (the dispatcher uses `BatchMode=yes`, so a password prompt fails).
- In a zsh login shell: node 24.11 or later, pnpm, git, curl and zstd on the PATH, and `~/.claude/bin/heavy`.
- Free disk: about 4 GB for the original, kept once per machine, and a few GB for each run.

Everything else is prepared by the run: the repository copy, the install, the browsers, the original and the build. Nothing is left behind except the cached original; `--keep` keeps the run folder and stops only the servers.

## It never waits without end

- ssh connects within 20 s or fails, and closes a link that stops answering for a minute (`ServerAliveInterval=15`, `ServerAliveCountMax=4`).
- Every call to a host has a deadline: 2 minutes for a status poll, 20 minutes for copying a job's folder, 10 minutes otherwise. A call past its deadline is killed.
- A job's status is polled every 20 s. Each poll also checks that the job's process is still alive, so a job whose process died without writing an exit status counts as lost at the next poll. A host that has not answered for 30 minutes loses its running jobs.
- A job whose results came back counts as done, even if the dispatcher lost track of it afterwards. A lost job with no results is run once more, then reported failed. A host that loses two jobs in a row stops taking jobs. Jobs that no host is left to run are reported failed.
- A job waiting in heavy's queue is alive, and is waited for. Every 10 minutes the log names each running job and how long it has run, so a quiet stretch of long jobs shows as work.

## What was measured, and what was not

Measured on 2026-12-05 and 2026-12-06 (build `shadcn-ui-build-0f2fba840fd3`, original `cdfdad623a71`, checker at 26e5211b):
- One route at a time on mini-1 at load about 30, with 18 journey sessions (the check's default on an 18-core machine): 0.44 to 0.69 times the hosted time, on 6 routes. Mini then hosted, in seconds: 279 vs 478, 253 vs 506, 476 vs 1085, 696 vs 1217, 969 vs 1406, 1394 vs 2261.
- Four jobs at once on mini-2, each with 18 sessions and 1 core reserved: 12 routes in 45 minutes, but 7 of the 12 stopped on old-side page loads during bursts of load 115 to 172. That is why each job now opens 4 sessions and reserves 4 cores, as a hosted runner.
- Two runner-sized jobs at once on mini-2 (with the lane still inside each check): load 60, 8 other jobs held in heavy's queue for 28 minutes, and single-route jobs still running at 30 minutes when the run was stopped. No route time at runner size was measured.
- A one-route run on mini-1 through the dispatcher went from prepare to merge and gate on its own, in 8 minutes.

Not measured:
- Route time on a mini at runner size, so routes per hour per mini is an estimate: 5.2 to 8.7 (2 runner-sized jobs under heavy's 8-core budget, at 830 to 1385 s a route).
- `check --only busy` and `busy-join` on a real route. They are covered by unit tests only; the one live run waited in heavy's queue and was stopped.
- A run of the whole site. At the estimate above it would take about 40 to 65 hours on two minis, including about 5.5 hours per mini of the busy lane run alone (242 template representatives at about 165 s each).

## Running it

From a checkout of the commit to check, on any machine that reaches the hosts by ssh:

```
caffeinate -i node scripts/check-hosts.ts run --hosts mini-1:8,mini-2:8 \
  --build https://github.com/compiled-run/markless-migrate/releases/download/<build release>/shadcn-ui-output.tar.gz \
  --earlier run:<an earlier check.yml or pipeline run> --out ~/check-hosts-out/<name>
```

- `--hosts` takes a comma-separated list of `host:lanes`. `localhost` runs on the dispatcher machine without ssh.
- `--earlier run:<id>` reads the route times from that run's artifacts, and `--survey run:<id>` reuses its layout survey.
- `--only <routes>` checks a subset, and `--ref <commit>` checks a commit other than the checkout.
- The log is printed to the terminal, and `<out>/jobs.json` holds each job's host, times and result.
