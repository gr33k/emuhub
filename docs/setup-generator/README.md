# Setup Builder

[Open the Builder](https://emuhub.tv/setup/) on the computer you'll use to access Admin. For a NAS, enter its private IPv4 address. Select your systems, generate and download `compose.yml`. Keep the tab open. Edit the game paths, run `docker compose up -d` on the Docker host and click **Open Admin** within an hour.

Your browser generates the private link. Only a fingerprint goes in the Admin service configuration. Generate a new file for each installation. Keep the link private; use a trusted network or local HTTPS. If you close the tab, [get a fresh terminal link](../public-wiki/Installation.md#first-sign-in-only).

## Running the Builder locally (optional)

Extract the [source archive](https://github.com/gr33k/emuhub/archive/refs/heads/main.zip). From the folder containing `docs`, run:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory docs
```

On Windows use `py -3` instead of `python3`. Open [the local picker](http://127.0.0.1:8765/setup-generator/). Choose your systems, generate the file, and edit the host folders in `compose.yml`. Stop the picker with Ctrl+C. Keep proxy credentials private.

To check the templates from the repository root, run `node --test docs/setup-generator/generator.test.mjs` with Node 24 or newer.
