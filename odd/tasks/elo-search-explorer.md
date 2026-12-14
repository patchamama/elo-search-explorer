# ELO Search Explorer

A static search page that queries an ELO Indexserver and Elasticsearch endpoints straight from the browser. No backend, no build step, no dependencies: the same files run from GitHub Pages, from a USB stick or from a local folder, and the endpoints you add stay in that browser.

## Specs

S1. The page runs with no server behind it: plain files, served by anything (GitHub Pages, `file://`, a static host). No build step, no runtime dependencies.

S2. Sources can be added, edited and removed in the page, and they persist in the browser (`localStorage`) across reloads: an ELO Indexserver (URL, user, password) and an Elasticsearch endpoint (URL, index, optional credentials).

S3. Searching an ELO source runs `findFirstSords` with `findDirect` (name, fulltext, memo and index) and lists name, mask and GUID; opening a hit reads it with `checkoutDoc`/`checkoutSord` and offers the ELO web link.

S4. Searching an Elasticsearch source runs `POST {url}/{index}/_search` and lists the hits with their score and fields, with the raw JSON available.

S5. Every source shows its own state: not configured, no answer (network or CORS, with the message), refused (the endpoint answered with an error, with its message), or answering. A failure of one source never hides the results of another.

S6. The last queries and the sources survive a reload; nothing is sent anywhere except to the endpoints the user configured.

S7. The README states what the project is, how to run it, the technology badges, the CORS requirement and the security note about credentials kept in the browser.

## Tasks

| ID | Spec | What it covers | Commit |
| --- | --- | --- | --- |
| T1 | S1 | Static shell: `index.html`, `styles.css`, ES modules, no dependencies, no build | pending |
| T2 | S2 | Source model and `localStorage` store, with import/export | pending |
| T3 | S3 | ELO client: `findFirstSords` search, `checkoutDoc`/`checkoutSord` detail, web link | pending |
| T4 | S4 | Elasticsearch client: `_search`, hits, raw JSON | pending |
| T5 | S5 | Per-source state, error isolation, search across sources | pending |
| T6 | S6 | Persisted history and last query | pending |
| T7 | S7 | README with badges, no emojis; Pages workflow; deploy | pending |

## Log

L1 (user, verbatim): "hay una app que se llama algo así como elo search explorer y me gustaría que se cree una repo en gh con ese nombre y que también funcione en modo offline sin backend y se haga un deploy en gh de la misma, permitiendo hacer consultas a elo directamente o a urls con elastic search que se puedan agregar y que queden guardadas de forma persistente en el navegador, crea un readme moderno para este proyecto con tags de tecnologías usadas y sin emojies"

L2 (evidence, from the existing explorer at `elo-stack-installer/explorer/api.js`): the ELO search is `POST {ix}/rest/IXServicePortIF/findFirstSords` with `{findInfo:{findDirect:{query, searchInSordName, searchInFulltext, searchInMemo, searchInIndex}}, max, sordZ:{bset:'-1'}}`, closed with `findClose` when the answer carries a `searchId`; the detail is `checkoutDoc` with `checkoutSord` as fallback, and the web link is `{web}/plugin/de.elo.ix.plugin.proxy/web/pages/startup.jsp?guid=(<guid>)`. The Elasticsearch search is `POST {es}/{index}/_search`.

L3 (user, verbatim): "si. Revisa porque el elo search explorar no se parece al que aparece aqui, parece otra app."

L4 (alignment, from `elo-stack-installer/explorer/search.html`, `view.js`, `samples.js`): the new page is now the same app as the explorer in the stack installer, with the backend replaced by browser calls. Same look (orange gradient header, rounded cards, groups of examples), same sections (test documents, search with the editable Elasticsearch request and index fields), same example queries, same source model (one ELO installation with an optional Elasticsearch URL), same history key (`eloSearchHistory`), and the same presentation helpers (`view.js`) and sample documents (`samples.js`) that the explorer already shipped, turned into ES modules. Only the parts that need a server were replaced:
- `/api/search` → the browser sends the same `query_string` body to the cluster and reads the entries with the same `terms` filter.
- `/api/doc?guid=` → `checkoutDoc` with `checkoutSord` as fallback, from the browser.
- `/api/file` (preview and download) → dropped; the card offers the ELO web client and the `elodms:` link, and the README says why.
- `/samples/ix/<method>` and `/samples/upload` → the same Indexserver operations through the page's client, including the raw-byte upload to the URL `checkinDocBegin` returns.
- `/es/fields` → `GET {index}/_mapping`.
- `db.html` → a page that explains the SQL limit and opens a web SQL client.
