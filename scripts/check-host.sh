#!/usr/bin/env bash
# One machine's part of a whole-site check that scripts/check-hosts.ts spreads over machines you own (docs/check-hosts.md).
# The coordinator runs it on each host, locally or over ssh, from that run's copy of the repository ($RUN/src):
#   check-host.sh prepare <run dir> <site> <originalId> <build url>   installs, restores the original, unpacks the port
#   check-host.sh serve <run dir> <site> <old workers>                 serves both sides; prints OLD=<origin> NEW=<origin>
#   check-host.sh job <run dir> <job dir>                               runs one job (job.env and targets.json in the job dir)
#   check-host.sh stop <run dir>                                        stops both servers
#   check-host.sh clean <run dir>                                       stops both servers and removes the run dir
# Every check goes through ~/.claude/bin/heavy (HEAVY), so it takes its share of the machine through the same queue as the
# other work there, and waits as long as it takes (HEAVY_MAX_WAIT=0).
set -euo pipefail
HEAVY="${HEAVY:-$HOME/.claude/bin/heavy}"
CACHE="${CHECK_HOSTS_CACHE:-$HOME/.cache/check-hosts}"
REPO="${CHECK_HOSTS_REPO:-compiled-run/markless-migrate}"
cmd="${1:?usage: check-host.sh prepare|serve|job|stop|clean <run dir> ...}"
RUN="${2:?run dir}"
SRC="$RUN/src"

# A port free on this machine with the n after it free too (serve-old.sh puts its copies of `next start` on port+1..port+n).
free_port() {
	local p="$1" n="$2" i ok
	while :; do
		ok=1
		for i in $(seq 0 "$n"); do if lsof -nP -iTCP:$((p + i)) -sTCP:LISTEN > /dev/null 2>&1; then ok=0; break; fi; done
		[ "$ok" = 1 ] && { echo "$p"; return; }
		p=$((p + n + 1))
	done
}

# The original's build restored once per machine, by id, from its public release (.github/actions/old-site/original.sh's
# checks: the manifest names this id, its fixtures are this checkout's, the archive matches its digest).
restore_original() {
	local site="$1" id="$2" dest="$CACHE/originals/$2"
	[ -f "$dest/.restored" ] && return
	local tag="original-$site-${id:0:12}" tmp="$CACHE/originals/.tmp-$$" base
	base="https://github.com/$REPO/releases/download/$tag"
	rm -rf "$tmp" && mkdir -p "$tmp"
	curl -fsSL "$base/manifest.json" -o "$tmp/manifest.json"
	manifest() { node -p "JSON.parse(require('fs').readFileSync('$tmp/manifest.json','utf8'))['$1']"; }
	[ "$(manifest originalId)" = "$id" ] || { echo "$tag's manifest names another original" >&2; exit 1; }
	local fixtures=none
	[ ! -f "$SRC/deploy/$site/old-fixtures.json" ] || fixtures=$(shasum -a 256 "$SRC/deploy/$site/old-fixtures.json" | cut -c1-64)
	[ "$(manifest fixtures)" = "$fixtures" ] || { echo "the original $id was published with other fixtures than deploy/$site/old-fixtures.json" >&2; exit 1; }
	for part in $(manifest parts); do curl -fsSL "$base/$part" -o "$tmp/$part"; done
	# shellcheck disable=SC2046
	[ "$(cat $(find "$tmp" -name 'old-site.tar.zst.*' | sort) | shasum -a 256 | cut -c1-64)" = "$(manifest archive)" ] || { echo "the original $id's archive does not match its digest" >&2; exit 1; }
	# shellcheck disable=SC2046
	cat $(find "$tmp" -name 'old-site.tar.zst.*' | sort) | zstd -d -q | tar -x -C "$tmp"
	# The original is a Linux build: its esbuild and sharp get this machine's binaries beside the Linux ones.
	local pnpm="$tmp/old/node_modules/.pnpm" v libvips
	for d in "$pnpm"/esbuild@*/node_modules/esbuild; do
		[ -d "$d" ] || continue
		v=$(node -p "require('$d/package.json').version")
		add_binary "@esbuild/$(node -p 'process.platform + "-" + process.arch')@$v" "$(dirname "$d")/@esbuild"
	done
	for d in "$pnpm"/sharp@*/node_modules/sharp; do
		[ -d "$d" ] || continue
		v=$(node -p "require('$d/package.json').version")
		libvips=$(node -p "require('$d/package.json').optionalDependencies['@img/sharp-libvips-' + process.platform + '-' + process.arch] ?? ''")
		add_binary "@img/sharp-$(node -p 'process.platform + "-" + process.arch')@$v" "$(dirname "$d")/@img"
		[ -z "$libvips" ] || add_binary "@img/sharp-libvips-$(node -p 'process.platform + "-" + process.arch')@$libvips" "$(dirname "$d")/@img"
	done
	mv "$tmp/old" "$dest" && rm -rf "$tmp" && touch "$dest/.restored"
}

# add_binary <package@version> <scope dir>: the package unpacked into the scope folder beside the module that loads it.
add_binary() {
	local spec="$1" into="$2" name tgz
	name="${spec%@*}"
	[ -d "$into/${name#*/}" ] && return
	tgz=$(cd "$CACHE" && npm pack --silent "$spec" | tail -n 1)
	mkdir -p "$into/${name#*/}" && tar -xzf "$CACHE/$tgz" -C "$into/${name#*/}" --strip-components 1 && rm -f "$CACHE/$tgz"
}

case "$cmd" in
	prepare)
		site="$3" id="$4" build="$5"
		mkdir -p "$CACHE/originals" "$RUN/tmp"
		(cd "$SRC" && HEAVY_MAX_WAIT=0 "$HEAVY" pnpm install --frozen-lockfile > "$RUN/tmp/install.log" 2>&1) || { tail -n 30 "$RUN/tmp/install.log" >&2; exit 1; }
		(cd "$SRC" && pnpm exec playwright install chromium firefox webkit > "$RUN/tmp/browsers.log" 2>&1) || { tail -n 30 "$RUN/tmp/browsers.log" >&2; exit 1; }
		restore_original "$site" "$id"
		# The port's archive once per host: every job's ci-serve.sh new reads it from here.
		[ -f "$RUN/output.tar.gz" ] || curl -fsSL "$build" -o "$RUN/output.tar.gz"
		echo "prepared $(hostname -s): original ${id:0:12}, $(du -h "$RUN/output.tar.gz" | cut -f1) build"
		;;
	serve)
		site="$3" workers="${4:-1}" id="$(cat "$RUN/original-id")"
		mkdir -p "$RUN/tmp"
		old=$(free_port 4000 "$workers")
		new=$(free_port 3000 0)
		# A copy of the original (a clone on APFS, so no space): it was built for http://localhost:4000, and links and og:url
		# name that origin. On another port, every file naming it names the port the copy is served on instead (same length).
		dest="$SRC/deploy/$site/old"
		rm -rf "$dest" && cp -cR "$CACHE/originals/$id" "$dest" 2> /dev/null || cp -R "$CACHE/originals/$id" "$dest"
		if [ "$old" != 4000 ]; then
			grep -rlF 'localhost:4000' "$dest/apps" 2> /dev/null | while IFS= read -r f; do LC_ALL=C perl -pi -e "s/localhost:4000/localhost:$old/g" "$f"; done
		fi
		# Each server in a process group of its own (set -m), so stop ends it with everything it started.
		set -m
		(cd "$SRC" && RUNNER_TEMP="$RUN/tmp" OLD_PORT="$old" OLD_WORKERS="$workers" bash "deploy/$site/ci-serve.sh" old) &
		echo $! > "$RUN/old.pgid"
		wait $! || { echo "the old site did not start on $(hostname -s):$old" >&2; tail -n 30 "$RUN/tmp/old-serve.log" >&2; exit 1; }
		(cd "$SRC" && RUNNER_TEMP="$RUN/tmp" PORT="$new" bash "deploy/$site/ci-serve.sh" new "file://$RUN/output.tar.gz") &
		echo $! > "$RUN/new.pgid"
		wait $! || { echo "the port did not start on $(hostname -s):$new" >&2; exit 1; }
		# What the machine did while the run served, every 30 s: load, free memory, and the CPU and memory of each kind of process
		# (the browsers, the original's server, workerd), for the run's report on what limited it.
		(while :; do
			printf '%s load %s free_gb %s ' "$(date +%s)" "$(sysctl -n vm.loadavg | awk '{print $2}')" "$(vm_stat | awk '/page size/{p=$8}/Pages free/{f=$3}/File-backed/{c=$3}END{printf "%.1f", (f+c)*p/2^30}')"
			ps -Ao pcpu=,rss=,comm= | awk '{c=$3; sub(/.*\//,"",c); if (c ~ /chrome|Chromium/) c="chromium"; else if (c ~ /firefox|plugin-container/) c="firefox"; else if (c ~ /WebKit|pw_run/) c="webkit"; cpu[c]+=$1; mem[c]+=$2} END {for (k in cpu) if (cpu[k] >= 20) printf "%s=%d%%/%.1fG ", k, cpu[k], mem[k]/1048576; print ""}'
			sleep 30
		done) > "$RUN/tmp/load.log" 2>&1 &
		echo $! > "$RUN/mon.pgid"
		set +m
		printf 'OLD=http://localhost:%s\nNEW=http://127.0.0.1:%s\n' "$old" "$new" | tee "$RUN/origins.env"
		;;
	job)
		job="${3:?job dir}"
		# shellcheck disable=SC1091
		. "$job/job.env"
		# shellcheck disable=SC1091
		. "$RUN/origins.env"
		# A fresh copy of the app for each job: its .migrate holds only what this job writes, as a CI shard's does.
		app="$job/app"
		mkdir -p "$job/out"
		rm -rf "$app" && mkdir -p "$app" && (cd "$SRC/$APP" && tar --exclude ./.migrate -cf - .) | tar -xf - -C "$app"
		mkdir -p "$app/.migrate/cache/old" "$app/.migrate/slow-network"
		[ ! -d "$job/reuse-in" ] || { mkdir -p "$app/.migrate/reuse" && cp -R "$job/reuse-in/." "$app/.migrate/reuse/"; }
		flags=$(cd "$SRC" && node scripts/ci-flags.ts check "${CONCURRENCY:-}" "${TIMEOUT:-}")
		# A check opens as many journey sessions at once as its machine has CPUs (src/check/journeys.ts): 4 on a hosted runner,
		# 18 on a mini, where four jobs at once had 64 sessions on 18 cores and old-side loads ran past their limit. Each job
		# opens what a CI shard opens.
		export MARKLESS_MIGRATE_JOURNEY_SESSIONS="${JOURNEY_SESSIONS:-4}"
		status=0
		cd "$app"
		if [ "$KIND" = survey ]; then
			# shellcheck disable=SC2086
			HEAVY_MAX_WAIT=0 HEAVY_CORES="$CORES" HEAVY_GB="$GB" "$HEAVY" node "$SRC/src/cli.ts" check --old "$OLD" --new "$OLD" --targets "$job/targets.json" --site-targets "$SRC/$TARGETS" --write-layout-survey "$job/out/layout-survey.json" $flags ${FLAGS:-} --no-cache > "$job/out/check.txt" 2>&1 || status=$?
			exit "$status"
		fi
		closures=$({ find "$RUN/tmp/new" -path '*/.markless/*/interaction-closures.json' 2> /dev/null || true; } | head -n 1)
		reuse="--reuse .migrate/reuse${closures:+ --closures $closures}"
		slices=""
		case "$KIND" in
			explore) slices="--slices explore --slice-dir $job/slice" ;;
			replay) slices="--slices replay --slice $SLICE --slice-dir $job/slice" ;;
			finish) slices="--slices finish --slice-dir $job/slice" ;;
		esac
		# A part of a sliced route holds that route alone, so the slice's own limit (check.yml's SLICE_TIMEOUT), not a route's, bounds it.
		[ -z "$slices" ] || { reuse=""; flags=$(cd "$SRC" && node scripts/ci-flags.ts check "${CONCURRENCY:-}" 18000); }
		# The busy-CPU lane keeps every CPU of the machine busy, which on a shared host would load every other job running there
		# too. So the dispatcher gives each check its own busy job (KIND=busy: `check --only busy`, the lane alone on the same
		# pages), run with nothing else of the run on the host, and the other jobs leave the lane out (BUSY_APART=1);
		# check-shards.ts busy-join then adds the lane to the check's results.
		only=""
		cores="$CORES"
		if [ "$KIND" = busy ]; then
			only="--only busy"
			reuse=""
			# The whole of heavy's processor budget here, so heavy keeps its other jobs off the machine while the lane runs.
			cores=$("$HEAVY" --status 2> /dev/null | sed -n 's/^budget \([0-9.]*\) cores.*/\1/p')
			cores="${cores:-$CORES}"
		elif [ "${BUSY_APART:-}" = 1 ]; then
			flags=" $flags "
			flags="${flags// --busy-cpu / }"
			FLAGS=" ${FLAGS:-} "
			FLAGS="${FLAGS// --busy-cpu / }"
		fi
		# check.yml's Check step, word for word but for the origins and paths.
		# shellcheck disable=SC2086
		MARKLESS_MIGRATE_PROFILE=1 HEAVY_MAX_WAIT=0 HEAVY_CORES="$cores" HEAVY_GB="$GB" "$HEAVY" node "$SRC/src/cli.ts" check --old "$OLD" --new "$NEW" --targets "$job/targets.json" --site-targets "$SRC/$TARGETS" --layout-survey "$RUN/layout-survey.json" $flags $reuse $slices $only ${FLAGS:-} > "$job/out/check.txt" 2>&1 || status=$?
		# 1 is a red route and 4 a partial run: both are results.
		[ "$status" -eq 0 ] || [ "$status" -eq 1 ] || [ "$status" -eq 3 ] || [ "$status" -eq 4 ] || { tail -n 40 "$job/out/check.txt" >&2; exit "$status"; }
		# The rows the check recorded, judged again with no browser (check.yml's next step); a slice part has no report of its own.
		if [ "$KIND" = check ] || [ "$KIND" = finish ] || [ "$KIND" = busy ]; then
			node "$SRC/src/cli.ts" check judge .migrate/observations --report .migrate/report.json > "$job/out/judge.txt" 2>&1 || { cat "$job/out/judge.txt" >&2; exit 6; }
			node "$SRC/scripts/check-shards.ts" times .migrate "$job/out/route-times.json" > /dev/null || true
			mkdir -p "$job/out/.migrate"
			for d in report.json check-progress reuse cache/old slow-network; do
				[ ! -e ".migrate/$d" ] || { mkdir -p "$job/out/.migrate/$(dirname "$d")" && cp -R ".migrate/$d" "$job/out/.migrate/$d"; }
			done
		fi
		cd "$job" && rm -rf "$app"
		;;
	stop)
		for side in mon old new; do
			[ -f "$RUN/$side.pgid" ] || continue
			pgid=$(cat "$RUN/$side.pgid")
			kill -TERM -- "-$pgid" 2> /dev/null || true
			for _ in $(seq 1 20); do kill -0 -- "-$pgid" 2> /dev/null || break; sleep 0.5; done
			kill -KILL -- "-$pgid" 2> /dev/null || true
			rm -f "$RUN/$side.pgid"
		done
		;;
	clean)
		bash "$0" stop "$RUN"
		rm -rf "$RUN"
		;;
	*) echo "usage: check-host.sh prepare|serve|job|stop|clean <run dir> ..." >&2; exit 2 ;;
esac
