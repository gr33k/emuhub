# Generate a Compose file

For a first installation, the [LAN starter](https://github.com/gr33k/emuhub/releases/download/v0.1.0-beta.2/compose.lan.yml) needs no builder. Use the builder if you want different folder names, a selection of systems, or an Nginx Proxy Manager stack.

## Run the builder locally

Download and extract the [Beta 2 source](https://github.com/gr33k/emuhub/releases/tag/v0.1.0-beta.2) or use the matching release checkout. From the folder containing the root README and the `docs` directory, run the following with Python 3:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory docs
```

On Windows, use `py -3` in place of `python3`. Open `http://127.0.0.1:8765/setup-generator/` on that computer. Opening the HTML file directly can prevent the browser from loading the system list.

1. Enter `gr33k420/emuhub:v0.1.0-beta.2` as the image reference, or use the [exact digest](Release-Status.md).
2. Choose your network mode and pick the systems you own. Point each host path to its ROM folder. Keep the paths inside the containers unchanged.
3. Select **Generate setup files**. Put the Compose output in `compose.yml` and the private settings in `.env` together in a new directory outside the checkout. Never put a Docker Hub access token in either file.
4. Stop the local builder with Ctrl+C. From the new directory, run `docker compose config --quiet`. Then follow [LAN installation](Installation.md) or [reverse proxy setup](Reverse-Proxy.md).

The builder does not install Docker, create users or start the server. Keep your settings and backups out of version control.
