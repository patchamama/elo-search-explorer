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

- **Two kinds of source.** An ELO Indexserver (URL, user, password) or an Elasticsearch endpoint (URL, index, user/password or an API key). Add as many as you want and tick which ones a search should use.
- **Search ELO directly.** The page calls `findFirstSords` with `findDirect` (name, full text, memo and index), shows name, mask and GUID, and reads a hit with `checkoutDoc`, falling back to `checkoutSord`, to show its mask, path and index fields. Every hit links to the ELO web client.
- **Search Elasticsearch directly.** The page posts to `{url}/{index}/_search` with a `multi_match` over every field, and shows the hits with their score, index and raw JSON.
- **Per-source state.** Each source says whether it answers, whether the endpoint answered with an error (and which), or whether nothing answered at all (network or CORS). One source failing never hides the results of another.
- **It remembers.** Sources, the selected ones and the recent queries are kept in this browser (`localStorage`). The export copies the sources without passwords, so the file can travel.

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

## What it does not do

- It does not connect to SQL Server or PostgreSQL: a browser has no TCP sockets, and neither database speaks HTTP.
- It does not preview document contents. It shows metadata, index fields and the link to the ELO web client.
- It does not keep a server-side session or share sources between browsers or people: the source list lives in each browser.

## Development

```bash
npm test             # node:test, no dependencies
npm start            # static server for the same files GitHub Pages publishes
```

| Path | What it holds |
| --- | --- |
| `index.html`, `styles.css` | the page and its theme (light and dark) |
| `src/store.js` | sources and history: validation and `localStorage` |
| `src/elo.js` | ELO Indexserver client: search, object detail, web link |
| `src/elastic.js` | Elasticsearch client: `_search`, hits, cluster probe |
| `src/search.js` | runs one query against every active source, one verdict each |
| `src/app.js` | rendering and wiring |
| `test/` | unit tests for the clients and the store, with a stubbed `fetch` |
| `.github/workflows/pages.yml` | tests, then publishes the static files to GitHub Pages |

Deployment is a copy: the workflow runs the tests and publishes `index.html`, `styles.css` and `src/`. There is nothing to build, so there is nothing that can drift between the repository and the live page.
