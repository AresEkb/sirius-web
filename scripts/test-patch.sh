#!/bin/bash

# Copyright (c) 2026 Obeo.
# This program and the accompanying materials
# are made available under the terms of the Eclipse Public License v2.0
# which accompanies this distribution, and is available at
# https://www.eclipse.org/legal/epl-2.0/
#
# SPDX-License-Identifier: EPL-2.0
#
# Contributors:
#     Obeo - initial API and implementation

set -Eeuo pipefail

# Replay all local topics without changing the source checkout or its rerere cache.
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
source_repo=$(git -C "$script_dir" rev-parse --show-toplevel)
source_cache=$(git -C "$source_repo" rev-parse --path-format=absolute --git-path rr-cache)
test_dir=$(mktemp -d)
trap 'status=$?; if [ "$status" -eq 0 ]; then rm -rf -- "$test_dir"; else printf "Replay logs retained in %s\n" "$test_dir" >&2; fi' EXIT
repo="$test_dir/repo"
git clone --quiet --shared --no-checkout "$source_repo" "$repo"
git -C "$source_repo" for-each-ref --format='update %(refname) %(objectname)' refs/heads |
  git -C "$repo" update-ref --stdin
git -C "$repo" config user.name 'Patch replay test'
git -C "$repo" config user.email 'patch-replay@example.invalid'
# The production script must override even explicitly enabled personal rerere.
git -C "$repo" config rerere.enabled true
git -C "$repo" config rerere.autoupdate true

cache_fingerprint() {
  find "$repo/.git/rr-cache" -type f -exec sha256sum {} + | sort
}

expected_tree=
for mode in existing empty; do
  rm -rf -- "$repo/.git/rr-cache"
  if [ "$mode" = existing ] && [ -d "$source_cache" ]; then
    cp -R -- "$source_cache" "$repo/.git/rr-cache"
  else
    mkdir -p -- "$repo/.git/rr-cache"
  fi
  cache_fingerprint > "$test_dir/$mode-before"
  git -C "$repo" switch --quiet den/enh/scripts
  if ! (cd -- "$repo" && ./scripts/patch.sh) > "$test_dir/$mode.log" 2>&1; then
    tail -n 80 "$test_dir/$mode.log" >&2
    exit 1
  fi
  cache_fingerprint > "$test_dir/$mode-after"
  cmp "$test_dir/$mode-before" "$test_dir/$mode-after"
  test -z "$(git -C "$repo" status --porcelain)"
  test "$(tail -n 1 "$test_dir/$mode.log")" = Success
  tree=$(git -C "$repo" rev-parse HEAD^{tree})
  if [ -n "$expected_tree" ]; then
    test "$tree" = "$expected_tree"
  fi
  expected_tree=$tree
  printf 'PASS: full replay with %s rerere cache; cache unchanged\n' "$mode"
done
