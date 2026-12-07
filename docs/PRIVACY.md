# Privacy & Security

## Local-first, zero telemetry

`chartcraft render`, `chartcraft verify`, `chartcraft export`, `chartcraft themes`
and `chartcraft types` run entirely in Node.js on your machine:

- no outbound network request
- no analytics, no crash reporting, no update check
- no usage counter, no identifier, no timestamp sent anywhere

Your CSV/JSON never leaves your disk. The generated HTML does not reference a CDN,
so opening it later does not phone home either.

## The one network command

`chartcraft onboard <url>` is the only command that opens a connection, and only
because you asked it to:

| Property | Value |
| --- | --- |
| Requests | one `GET` for the page, plus at most one for a linked stylesheet |
| Byte cap | 2 MB per response |
| Timeout | 12 s per request, abortable |
| Cookies | none sent or stored |
| JavaScript | never executed — the HTML is parsed as text |
| Destination | whatever URL you typed; nothing is posted back |
| What is stored | `brand-theme.json` on your disk, containing only colours and font stacks |

Nothing about the fetched page is retained beyond the extracted colours.

## Installation safety

Standard `npm` / `git clone`. No `curl | bash` bootstrap, no postinstall script in
this package, no bundled binary.

Optional PNG rasterisers (`playwright`, `@resvg/resvg-js`, `sharp`) are the only
third-party packages the project can use, are `devDependencies`, and are never
required for verification or SVG export.

## Generated artifacts

A generated chart HTML contains:

- the source rows you passed in (inside `#chart-data`), which you put there
- the layout manifest (geometry only)
- an inlined runtime that reads and re-exports that data locally

It contains no remote script, no tracking pixel, no iframe, and no external font
request — the font stacks are system-font fallback chains.

## Verifier as an audit tool

Because the gates are pure functions of the HTML, `chartcraft verify` can audit a
chart produced by *any* tool, not just this one. It never executes the document,
never resolves a URL, and never writes anything unless you ask for `--json`.

## Reporting

Open an issue at
[github.com/youbilin/chartcraft-viz/issues](https://github.com/youbilin/chartcraft-viz/issues)
for anything that contradicts the above.
