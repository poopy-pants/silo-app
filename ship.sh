#!/usr/bin/env bash
set -e
MSG="${1:-Update}"
IFS='.' read -r MAJOR MINOR PATCH < VERSION
PATCH=$((PATCH + 1))
NEW="$MAJOR.$MINOR.$PATCH"
echo "$NEW" > VERSION
git add -A
git commit -m "$MSG (v$NEW)"
git tag "v$NEW"
git pull --rebase
git push --follow-tags
echo "Shipped v$NEW. GitHub is building it now."
