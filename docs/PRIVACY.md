# Privacy & Security Policy

`chartcraft-viz` is designed around a strict local-first, zero-telemetry guarantee:

- **Zero Telemetry**: `chartcraft verify` and `chartcraft export` run 100% locally in Node.js with zero outbound network requests, analytics beacons, or usage tracking.
- **No Remote Script Execution**: Installation uses standard `npm` / `npx` or local clone without `curl | bash` bootstrap scripts.
- **Explicit Network Boundary**: Only the user-invoked `chartcraft onboard <url>` command performs a single HTTP GET request to fetch public CSS/theme tokens from the specified URL.
- **Data Safety**: Your CSV/JSON datasets never leave your machine when generating or verifying HTML/SVG/PNG charts.
