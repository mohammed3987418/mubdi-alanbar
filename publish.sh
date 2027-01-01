#!/usr/bin/env bash
# ينشر ملفات الموقع وحدها إلى gh-pages، فلا تظهر الاختبارات والقواعد والأدوات في الموقع
set -euo pipefail
cd "$(dirname "$0")"
[ -z "$(git status --porcelain)" ] || { echo "FAILED: احفظ التعديلات (commit) أولًا"; exit 1; }
git push origin main
git fetch -q origin +gh-pages:refs/remotes/origin/gh-pages
export GIT_INDEX_FILE=$(mktemp -u)
trap 'rm -f "$GIT_INDEX_FILE"' EXIT
git ls-tree -r main | awk -F'\t' '$2 ~ /^(js|css|fonts|assets|vendor)\// || $2 ~ /^[a-z]+\.html$/ || $2 ~ /^(sw\.js|manifest\.webmanifest|\.nojekyll)$/' | grep -v 'README.md$' | git update-index --add --index-info
tree=$(git write-tree)
commit=$(git commit-tree "$tree" -p origin/gh-pages -m "نشر $(git rev-parse --short main)")
git push origin "$commit:refs/heads/gh-pages"
echo "DONE: published $(git rev-parse --short main)"
