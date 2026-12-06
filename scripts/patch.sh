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

# Update branches

# git restore . && git switch master && git pull
# git switch den/enh/scripts && git pull origin master --rebase && git push -f
# git switch den/enh/scripts && (git pull origin master --rebase || (sed -i '/^<<<<<<< HEAD$/,/^>>>>>>> / { /^<<<<<<< HEAD$/d; /^>>>>>>> /d; /^=======/ { h; d; }; /^=======/! { x; G; x; } }' CHANGELOG.adoc && git add CHANGELOG.adoc && git rebase --continue))
# git switch den/enh/scripts && (git pull origin master --rebase || (sed -i '/^<<<<<<< HEAD$/,/^>>>>>>> / { /^<<<<<<< HEAD$/d; /^>>>>>>> /d; /^=======/ { h; d; }; /^=======/! { x; G; x; } }' CHANGELOG.adoc && git add CHANGELOG.adoc && git rebase --continue)) && git push -f
# git rebase --continue && git push -f

# Replay checked resolutions only when Git produces the same normalized conflict.
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# Personal rerere entries may carry obsolete code outside the conflict hunks.
# Use them neither for cherry-picks nor to normalize the checked resolutions.
cherry_pick() {
  git -c rerere.enabled=false cherry-pick "$@"
}
resolution_root=$(mktemp -d)
trap 'rm -rf -- "$resolution_root"' EXIT

pick_topic() {
  local topic=$1 base first patch_commit cache conflicts id file preimage resolution resolved output cache_repo
  base=$(git merge-base origin/master "$topic")
  patch_commit=$(git rev-parse "$topic")
  first=$(git rev-list --reverse "$base..$topic" | sed -n '1p')
  [ -n "$first" ] || return 0

  # Apply the net diff like a single-commit topic, even before its history is squashed.
  if [ "$first" != "$patch_commit" ]; then
    patch_commit=$(
      GIT_AUTHOR_NAME=$(git show -s --format=%an "$first") \
      GIT_AUTHOR_EMAIL=$(git show -s --format=%ae "$first") \
      GIT_AUTHOR_DATE=$(git show -s --format=%aI "$first") \
        git commit-tree "$topic^{tree}" -p "$base" -m "$(git show -s --format=%s "$first")"
    )
  fi

  if output=$(cherry_pick --empty=drop "$patch_commit" 2>&1); then
    printf '%s\n' "$output"
    return
  fi

  # Normalize this conflict in a private repository with an empty rerere cache.
  # Only the unmerged index entries and the current worktree are needed.
  cache_repo=$(mktemp -d "$resolution_root/topic.XXXXXXXX")
  git init --quiet "$cache_repo"
  git rev-parse --path-format=absolute --git-path objects > "$cache_repo/.git/objects/info/alternates"
  git ls-files --unmerged -z | git --git-dir="$cache_repo/.git" update-index -z --index-info
  git --git-dir="$cache_repo/.git" --work-tree="$(git rev-parse --show-toplevel)" \
    -c rerere.enabled=true -c rerere.autoupdate=false rerere
  cache="$cache_repo/.git/rr-cache"
  conflicts="$cache_repo/.git/MERGE_RR"
  if [ ! -f "$conflicts" ]; then
    printf '%s\n' "$output" >&2
    return 1
  fi

  while IFS=$'\t' read -r -d '' id file; do
    preimage="$cache/${id%%.*}/preimage${id#${id%%.*}}"
    [ -f "$preimage" ] || continue
    resolution="$script_dir/patch-resolutions/$(git hash-object "$preimage").diff"
    [ -f "$resolution" ] || continue
    resolved=$(mktemp)
    if ! patch --batch --silent --fuzz=0 --output="$resolved" "$preimage" < "$resolution"; then
      rm -- "$resolved"
      printf '%s\n' "$output" >&2
      return 1
    fi
    cat -- "$resolved" > "$file"
    rm -- "$resolved"
    git add -- "$file"
  done < "$conflicts"

  if [ -n "$(git diff --name-only --diff-filter=U)" ]; then
    printf '%s\nNo saved resolution for these paths in %s:\n' "$output" "$topic" >&2
    git diff --name-only --diff-filter=U >&2
    return 1
  fi
  printf 'Resolved known overlaps in %s\n' "$topic"
  GIT_EDITOR=true cherry_pick --continue
}

# Apply patches

git switch metamodel
git reset --hard origin/master
pick_topic den/enh/scripts
cherry_pick den/enh/edit-plugins-localization
pick_topic den/enh/add-fronted-exports
cherry_pick den/enh/type-exports
pick_topic den/fix/drop-tree-clear-references
cherry_pick den/enh/remove-unused-palette-buttons --strategy-option theirs
pick_topic den/fix/use-key-codes
cherry_pick den/enh/sorted-tree-iterator
cherry_pick den/enh/improve-tables
cherry_pick den/enh/set-default-outside-label-width
cherry_pick den/enh/any-node-type-child-nodes-draggable
pick_topic den/fix/preserve-node-id-on-container-change
cherry_pick den/enh/drop-dialog
cherry_pick den/fix/forms-no-commit-on-completion-blur
cherry_pick den/fix/form-widget-remount-on-refresh
pick_topic den/fix/avoid-redundant-initial-form-render
cherry_pick den/enh/tree-context-menu-expand-select
cherry_pick den/fix/validator-factory-singleton
pick_topic den/enh/diagram-reflect-workbench-selection
cherry_pick den/enh/diagram-node-double-click-navigation
cherry_pick den/enh/keep-auto-route-on-edge-click
cherry_pick den/enh/single-click-tool-dialog
cherry_pick den/fix/emf-validation-adapter-factory-reuse
cherry_pick den/fix/undo-restore-deleted-object-references
cherry_pick den/fix/redo-initial-diagram-layout
cherry_pick den/enh/label-rotation
cherry_pick den/enh/bpmn-default-flow-marker
cherry_pick den/enh/persist-selection-on-node-recreate
cherry_pick den/enh/node-resize-change-handler
pick_topic den/enh/swimlane-resize-helper-lines
cherry_pick den/enh/multi-select-resize-scope
pick_topic den/fix/reparent-drop-position
pick_topic den/fix/resize-snap-to-grid
cherry_pick den/fix/diagram-grid-alignment
cherry_pick den/fix/border-node-drop-on-border
cherry_pick den/fix/palette-tool-contribution-scope
pick_topic den/fix/palette-null-payload
cherry_pick den/enh/select-model-on-pane-click --strategy-option theirs
cherry_pick den/fix/rubber-band-edge-selection
cherry_pick den/enh/diagram-select-all
cherry_pick den/fix/clear-selection-on-delete
cherry_pick den/fix/error-toast-variant
cherry_pick den/enh/form-label-for-input
cherry_pick den/fix/reuse-elk-layout-engine
pick_topic den/fix/input-failure-payload
pick_topic den/fix/layout-request-waits-its-turn
cherry_pick den/fix/keep-server-placed-node-position
cherry_pick den/fix/bounded-meter-tags
cherry_pick den/fix/measured-follows-the-layout
cherry_pick den/fix/gesture-in-a-mixed-change-batch

# Apply the Sirius changes formerly carried by the frontend package patches.
pick_topic den/fix/tree-filters-null-editing-context
pick_topic den/fix/tree-context-menu-position
pick_topic den/enh/palette-configuration-key
pick_topic den/fix/connector-handles-preserve-selection
pick_topic den/enh/collapsible-property-groups
pick_topic den/fix/form-toolbar-action-tooltips
pick_topic den/fix/diagram-description-null-payload
pick_topic den/enh/diagram-export-dom-hooks
pick_topic den/enh/diagram-palette-panel-api
pick_topic den/enh/floating-edge-endpoints
pick_topic den/fix/diagram-multi-node-drop-compatibility
pick_topic den/fix/keep-manual-creation-position
pick_topic den/fix/rectilinear-edge-geometry
pick_topic den/fix/preserve-stored-handle-coordinates
pick_topic den/fix/scope-diagram-keyboard-shortcuts
pick_topic den/fix/batch-connection-handle-refresh
pick_topic den/fix/index-diagram-conversion
pick_topic den/fix/index-diagram-layout-nodes
pick_topic den/fix/cache-rendered-edge-geometry
pick_topic den/fix/node-measurements-preserve-current-state
pick_topic den/fix/index-edge-crossings
pick_topic den/fix/index-diagram-selection-changes
pick_topic den/fix/stabilize-diagram-render-props
pick_topic den/fix/scope-diagram-viewport-updates
pick_topic den/fix/share-diagram-edge-markers
pick_topic den/fix/subscribe-to-zoom-during-label-interaction
pick_topic den/fix/skip-empty-edge-label-rendering
pick_topic den/fix/edge-label-drag-stop
pick_topic den/fix/update-only-active-helper-lines
pick_topic den/fix/use-stable-diagram-store-actions
pick_topic den/fix/virtualize-palette-search
pick_topic den/fix/measure-server-layout-edge-labels
echo Success

# Check and push

# git log --exclude=metamodel --branches --not master --decorate --graph
# git push --dry-run --force-with-lease origin $(git for-each-ref --format='%(refname):%(refname)' refs/heads | grep -Ev '^refs/heads/(master|metamodel):')
# git push --force-with-lease origin $(git for-each-ref --format='%(refname):%(refname)' refs/heads | grep -Ev '^refs/heads/(master|metamodel):')

# Publish frontend

# git switch den/enh/scripts && ./scripts/patch.sh && npm ci && npm run build && npm publish --workspaces --force --provenance=false && cd ../metamodel/metamodel/frontend && bun pm cache rm && (rm -R bun.lock node_modules metamodel/node_modules metamodel-application/node_modules/ || true) && bun install

# git switch den/enh/scripts && ./scripts/patch.sh && find -type f -regextype egrep -iregex '.*\.(json|ts|tsx)' -not -path '*/node_modules/*' -not -path '*/dist/*' -not -path '*/backend/*' -exec sed -i 's/@eclipse-sirius/@metamodeldev/' {} \; && npm ci && npx turbo run format && pushd ./packages/diagrams/frontend/sirius-components-diagrams && npm run format && popd && pushd ./packages/forms/frontend/sirius-components-forms && npm run format && popd && pushd ./packages/trees/frontend/sirius-components-trees && npm run format && popd && pushd ./packages/sirius-web/frontend/sirius-web && npm run format && popd && pushd ./packages/sirius-web/frontend/sirius-web-application && npm run format && popd && npm run build
# npm publish --workspaces --force --provenance=false
# cd ../metamodel/metamodel/frontend && bun pm cache rm && (rm -R bun.lock node_modules metamodel/node_modules metamodel-application/node_modules/ || true) && bun install

# Publish backend

# JAVA_HOME=/usr/lib/jvm/zulu21 USERNAME=$GITHUB_USERNAME PASSWORD=$GITHUB_TOKEN JAVA_TOOL_OPTIONS="-Duser.country=US -Duser.language=en" mvn clean verify -f packages/pom.xml -s settings.xml && JAVA_HOME=/usr/lib/jvm/zulu21 USERNAME=$GITHUB_USERNAME PASSWORD=$GITHUB_TOKEN mvn install -f packages/pom.xml -s settings.xml -DskipTests -Dcheckstyle.skip && JAVA_HOME=/usr/lib/jvm/zulu21 USERNAME=$GITHUB_USERNAME PASSWORD=$GITHUB_PUBLISH_TOKEN mvn deploy -f packages/pom.xml -s settings.xml -DskipTests -Dcheckstyle.skip
