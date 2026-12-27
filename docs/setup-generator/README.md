# Optional system picker

**Just want to run EmuHub?** [Copy the Docker stack](../public-wiki/Setup-Builder.md), fill in your paths and ports, and start it. Docker pulls the published image. No build or extra tools required.

To choose systems from a list instead, extract the [source archive](https://github.com/gr33k/emuhub/archive/refs/heads/main.zip). From the folder containing `docs`, run:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory docs
```

On Windows use `py -3` instead of `python3`. Open [the local picker](http://127.0.0.1:8765/setup-generator/). Choose your systems, generate the file, and edit the host folders in `compose.yml`. Stop the picker with Ctrl+C. Keep proxy credentials private.

To check the templates from the repository root, run `node --test docs/setup-generator/generator.test.mjs` with Node 24 or newer.
