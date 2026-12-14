# ELO Search Explorer

Search an ELO Indexserver or an Elasticsearch cluster straight from the browser. No backend, no build step, no dependencies: the page is a few static files, the endpoints you add stay in your browser, and the queries go from your browser to those endpoints.

**Live:** <https://patchamama.github.io/elo-search-explorer/>

![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E?logo=javascript&logoColor=black)
![HTML5](https://img.shields.io/badge/HTML5-vanilla-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-light%20%2F%20dark-1572B6?logo=css3&logoColor=white)
![No dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)
![GitHub Pages](https://img.shields.io/badge/deploy-GitHub%20Pages-222?logo=github-pages&logoColor=white)
![ELO Indexserver](https://img.shields.io/badge/ELO-Indexserver%20REST-005CA9)
![Elasticsearch](https://img.shields.io/badge/Elasticsearch-7.x%20%2F%208.x-005571?logo=elasticsearch&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520%20(tests%20only)-339933?logo=nodedotjs&logoColor=white)

## What it does

It is the same page as the **Search explorer** of the ELO stack installer (`explorer/search.html`, served at `http://localhost:5700/search/`): the same stylesheet, the same sections, the same examples and the same labels. The file was compared against the served page to confirm it, and then the labels that had drifted were aligned. The backend is replaced by calls this browser makes itself.

The one difference nobody can remove: that explorer starts with a source called *This installation*, injected by its server. Here the source list starts empty because there is no server to inject anything.

- **One source per ELO installation.** An Indexserver URL with its user and password, and optionally the Elasticsearch URL of its iSearch index with its own credentials. Add as many installations as you need and pick the one in the header.
- **Search through iSearch.** With an Elasticsearch URL the page sends the same `query_string` request the explorer sent (`stored_fields`, highlights), then reads the entries of the hits with one `terms` filter on `sord_guid` and shows one card per document with its name, highlights, form fields and mask.
- **Search through the Indexserver.** Without an Elasticsearch URL the page calls `findFirstSords` with `findDirect` (name, full text, memo and index): words and `elo_ext:pdf`, not the whole query syntax.
- **Everything the page shows, it reads itself.** The details of a card come from `checkoutDoc`, falling back to `checkoutSord`: mask, path, index fields and the link to the ELO web client.
- **Editable request and index fields.** The Elasticsearch body is shown and can be edited and run as written; **List index fields** reads the mapping and prints `field (type)`.
- **The same examples.** Document types, the sample documents, phrases, patterns, audio and video, and ELO fields, folded in groups.
- **Audio and video.** Two buttons list only audio or only video (`elo_ext:(mp3 OR wav OR ...)`). When the Indexserver hands out the stream of a document, the card grows a player: the page reads the bytes with the source's credentials, turns them into a Blob URL and hands them to the browser's own `<audio>` or `<video>`. The credentials never reach the player and the Blob URL is released when the dialog closes.
- **Test documents.** The sample files are filed into `ELO Explorer samples` through the Indexserver (`createSord`, `createDoc`, `checkinDocBegin`, upload, `checkinDocEnd`), and the page says which ones are missing. Own files can be filed the same way.
- **Per-source state.** Answers, refused (with the endpoint's message) or unreachable (network or CORS). One source failing never hides another.
- **It remembers.** Sources and the recent queries are kept in this browser (`localStorage`, the same `eloSearchHistory` key the explorer used). The export copies the sources without passwords.
- **Light, dark or automatic, and six palettes.** The Colors dialog pins the mode (light, dark, or follow the system) and picks the accent palette: ELO orange, ocean blue, forest green, royal violet, graphite, sunset coral. Both choices live in this browser and the Databases page follows them.

## Quick start

Open `index.html` with any static server, or run the one that ships with the repository:

```bash
npm start            # http://127.0.0.1:5173, no dependencies to install
```

Then **Add source**, paste the URL and credentials, and press **Test** before searching. The page also works from `file://`, but browsers treat `file://` as a null origin and most endpoints will refuse it: serve it over HTTP.

## Adding a source

| Field | ELO Indexserver | Elasticsearch |
| --- | --- | --- |
| URL | the web application, for example `https://elo.example:9090/ix-Repository` | the cluster, for example `https://elastic.example:9200` |
| Index | not used | the index or alias, `repository` by default |
| Credentials | an ELO user with read permission on the repository | a user and password, or an API key |
| Sent as | `Authorization: Basic` on `{url}/rest/IXServicePortIF/<operation>` | `Authorization: Basic` or `ApiKey` on `{url}/{index}/_search` |

## CORS: the one requirement

A browser can only call an endpoint that allows this page's origin. Both products refuse it by default, and the page can only report what happened, not work around it.

- **Elasticsearch**: enable `http.cors.enabled: true` and list this origin in `http.cors.allow-origin` (and `http.cors.allow-headers: Authorization, Content-Type`). This configuration is in `elasticsearch.yml` and needs a restart.
- **ELO Indexserver**: it does not send CORS headers for the Indexserver REST service. Put a reverse proxy in front of it that adds them for this origin and forwards the `Authorization` header, or use the ELO web client for a single object.

The status of each source tells the two failure modes apart: `no answer: network or CORS` when the request never got an answer, and `the endpoint answered with an error` with the endpoint's own message when it did.

## Security

- Credentials are kept in this browser's `localStorage`, in clear. Use an account with read-only permissions, and do not use it on a shared computer.
- Nothing is sent anywhere except to the endpoints you configured: there is no analytics, no telemetry and no third-party script.
- **Export** copies the sources without passwords or API keys. Imported sources have to be given their password again.
- The page never writes to ELO or to Elasticsearch: every call it makes is a read.

## What it does not do (and the explorer with a backend does)

- **No document preview or download of arbitrary files.** The explorer serves the file through its backend (`/api/file`). Here only audio and video are read, using the stream URL the Indexserver returns; everything else offers the ELO web client and the `elodms:` link.
- **No SQL page.** `db.html` explains why and opens a web SQL client, because a browser cannot speak TDS or the PostgreSQL protocol.
- **No server-side session.** The sources live in each browser: nobody shares them, and nothing is kept on a server.

## Development

```bash
npm test             # node:test, no dependencies
npm start            # static server for the same files GitHub Pages publishes
```

| Path | What it holds |
| --- | --- |
| `index.html`, `styles.css` | the page and its theme: light and dark, driven by `data-mode` and the palette variables |
| `src/theme.js` | the mode (light, dark, automatic) and the palettes, kept in `localStorage` |
| `src/clients.js` | the web SQL clients of the Databases page and their reachability probe |
| `src/media.js` | audio and video: extension kinds, listing queries, and the stream read into a Blob for the player |
| `src/store.js` | sources and history: validation and `localStorage` |
| `src/elo.js` | ELO Indexserver client: search, object detail, web link |
| `src/elastic.js` | Elasticsearch client: `_search`, hits, cluster probe |
| `src/search.js` | runs one query against every active source, one verdict each |
| `src/app.js` | rendering and wiring |
| `src/view.js` | presentation helpers the explorer already had: escaping, highlight terms, marks, icons, syntax colours |
| `src/samples.js` | the sample documents and their filing through the Indexserver |
| `db.html` | the Databases page: why SQL needs a backend, and a link to your web SQL client |
| `test/` | unit tests for the clients, the store and the samples, with a stubbed `fetch` |
| `.github/workflows/pages.yml` | tests, then publishes the static files to GitHub Pages |

Deployment is a copy: the workflow runs the tests and publishes `index.html`, `db.html`, `styles.css` and `src/`. There is nothing to build, so there is nothing that can drift between the repository and the live page.
