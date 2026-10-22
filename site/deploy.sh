#!/usr/bin/env bash
# Build the site and upload it to SiteGround (exploredearborn.com).
# Needs the deploy key at ~/.ssh/exploredearborn_siteground (imported in Site Tools → Devs → SSH Keys Manager).
# Uploads over the existing files; never touches public_html/.well-known (SSL) or ../private (waitlist).
set -euo pipefail
cd "$(dirname "$0")/.."

HOST=u3338-4bgq1vhrndxc@giowm1064.siteground.biz
PORT=18765
KEY=~/.ssh/exploredearborn_siteground
DEST=www/exploredearborn.com/public_html

# Admin portal first, so build.mjs can copy it to /admin.
[ -d admin/node_modules ] || npm --prefix admin ci
npm --prefix admin run build
node site/build.mjs
tar -czf - -C site/dist . | ssh -i "$KEY" -p "$PORT" -o BatchMode=yes "$HOST" "cd ~/$DEST && tar -xzf -"
echo "Deployed. SiteGround's server cache can serve old pages for ~3 minutes (flush: Site Tools → Speed → Caching)."
curl -s -o /dev/null -w "home %{http_code}\n" https://exploredearborn.com/
