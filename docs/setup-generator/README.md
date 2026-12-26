# Setup builder

This is a static, browser-only Compose builder. It generates `compose.yml` and a private `.env` for EmuHub v1 Beta (`gr33k420/emuhub:beta`). It does not upload paths or credentials, install cores, or validate game compatibility.

Follow the [local setup instructions](../public-wiki/Setup-Builder.md). Keep the generated .env file outside your Git checkout.

For maintainers with the full development sources, run these commands from the source root to refresh the registry and confirm the templates match it:

```sh
node scripts/docs/build-public-catalog.mjs
node --test docs/setup-generator/generator.test.mjs
node scripts/docs/validate-public-docs.mjs
```
