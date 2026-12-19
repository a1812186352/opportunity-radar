#!/usr/bin/env bash
set -euo pipefail
for attempt in 1 2 3; do
  node scripts/ingest.mjs
  git add -- data/batches
  if git diff --cached --quiet; then exit 0; fi
  npm test
  npm run build
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit -m 'Publish validated radar receipts'
  if git push origin HEAD:main; then exit 0; fi
  if [ "$attempt" = 3 ]; then exit 1; fi
  sleep $((attempt * 5))
  git fetch origin main
  git checkout --detach FETCH_HEAD
done
