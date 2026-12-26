# Web Player and Admin source review

This source snapshot is not a full release or a ready-to-run Docker image.
The installation examples in docs/public-wiki use published images only.
For development, use Node 24. Run npm ci, npm run build, and npm --prefix
server ci. Run npm --prefix server/netplay ci for the relay. The browser
build alone does not include runtime cores, theme media, or developer credentials.

The repository root Compose file is for building a reviewed source tree, not
for installing a public image. Supply the audited runtime and media inputs
first. Set EMUHUB_IMAGE to a unique local tag and set each SCREENSCRAPER_*_FILE
variable to an absolute path outside the checkout. Never commit those values.
Build the frontend service once; management uses the same image with a separate
server mode. The sample ports are for a trusted LAN, not public administration.
