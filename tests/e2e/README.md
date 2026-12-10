# End-to-end tests (Playwright)

Run against the production build served by `vite preview`:

```bash
pnpm --filter @arena/web build
pnpm test:e2e
```

If Playwright's expected Chromium revision is not installed (offline machines), point it at an existing browser:

```bash
PW_CHROMIUM_PATH=/path/to/chrome pnpm test:e2e
```
