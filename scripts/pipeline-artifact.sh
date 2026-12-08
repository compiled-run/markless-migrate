#!/usr/bin/env bash
# The pipeline's store of finished work: Actions artifacts named by the content key of what made them (pipeline.yml).
#   pipeline-artifact.sh find <name>                                prints the run id of the newest unexpired artifact so named
#   pipeline-artifact.sh in-run <name> <run id>                     prints the id of that run's unexpired artifact so named, if it has one
#   pipeline-artifact.sh build <artifact> <url> <dest dir>          puts a build's output.tar.gz in <dest dir>: from <url> when
#                                                                   given, else from the newest artifact so named
#   pipeline-artifact.sh take <captures dir> <store>                copies capture shards' recordings into a recording store, with
#                                                                   the empty folders each shard listed (an artifact drops them)
# Needs GH_TOKEN (actions: read) and GITHUB_REPOSITORY.
set -euo pipefail
newest() { gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$1&per_page=20" --jq "[.artifacts[] | select(.expired | not)] | sort_by(.created_at) | reverse | .[0] | $2 // empty"; }
case "${1:-}" in
	find)
		newest "${2:?name}" .workflow_run.id
		;;
	in-run)
		gh api "repos/$GITHUB_REPOSITORY/actions/runs/${3:?run id}/artifacts?name=${2:?name}&per_page=20" --jq '[.artifacts[] | select(.expired | not)] | .[0].id // empty'
		;;
	build)
		name="${2:?artifact}" url="${3:-}" dest="${4:?dest}"
		mkdir -p "$dest"
		if [ -n "$url" ]; then
			curl -fsSL "$url" -o "$dest/output.tar.gz"
		else
			id=$(newest "$name" .id)
			[ -n "$id" ] || { echo "no artifact $name" >&2; exit 1; }
			gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$id/zip" > "$dest/build.zip"
			unzip -q -o "$dest/build.zip" -d "$dest" && rm "$dest/build.zip"
		fi
		[ -f "$dest/output.tar.gz" ] || { echo "no output.tar.gz in the build" >&2; exit 1; }
		;;
	take)
		# A recording that found nothing is an empty folder its page's visit names, and an artifact keeps files only: without the
		# folder the page reads as never recorded and is recorded again. Each shard lists its empty folders (empty-dirs-<shard>).
		from="${2:?captures dir}" store="${3:?store}"
		[ -d "$from" ] || exit 0
		mkdir -p "$store"
		cp -R "$from/." "$store/"
		for list in "$store"/empty-dirs-*; do
			[ -f "$list" ] || continue
			(cd "$store" && xargs -0 -r mkdir -p) < "$list"
			rm "$list"
		done
		;;
	*) echo "usage: $0 find <name> | in-run <name> <run id> | build <artifact> <url> <dest dir> | take <captures dir> <store>" >&2; exit 2 ;;
esac
