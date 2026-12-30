#!/bin/sh
# Copy the one shared file into every example (each example must stay copy-paste complete).
set -e
cd "$(dirname "$0")/.."
for d in cloudflare-worker/src express supabase-hook/supabase/functions/before-user-created; do
  cp core/mailvetted-check.js "$d/mailvetted-check.js"
done
