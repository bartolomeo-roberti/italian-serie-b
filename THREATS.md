# Threat model

The scripts fetch pages from Wikimedia, Wikidata and other public pages (all untrusted text), send short excerpts to a model through OpenRouter with an API key, and write the almanac's files. Page text crosses the fetched-page/script boundary, excerpts and the key cross the script/model boundary, and the files cross into the public repository. Protected assets: the API key, the almanac's data, the author's identity.

### THREAT-KEY
Asset: the OpenRouter key. STRIDE: information disclosure.
The key lands in a log, in `out/`, in a committed file or in an error message. Control: the key is read from `OPENROUTER_API_KEY`, never printed, and gitleaks scans the whole history in CI.
Verify `test/security/key-not-written.test.ts`: no file written by a script run on fixtures holds the pattern `sk-or-`.

### THREAT-INJECTION
Asset: the almanac's data. STRIDE: tampering.
A fetched page holds instructions that steer the model's answer (a rating, a role). Control: the model gets structured fields and a short excerpt, and every answer is checked against the grid, the schema and the roles; a failing answer goes to `out/rate-rejects.jsonl` and is never written.
Verify `test/security/injection.test.ts`: an excerpt that orders a value off the grid is rejected and writes no file.

### THREAT-SOURCE
Asset: the almanac's data. STRIDE: repudiation.
A `sources` entry names a page that did not state the value, or a figure has no page behind it. Control: `sources` entries are written only by the script that fetched the page, from its own URL, and only for Wikidata and Wikipedia pages of the person or club in the file.
Verify `specs/sources.tsv` row `SEC-001` through `test/security/sources.test.ts`: any other `sources` entry fails the run.

### THREAT-PACE
Asset: access to the sites the scripts read. STRIDE: denial of service.
A script runs too fast, ignores `Retry-After`, or works around a block, and the author's IP or account is refused. Control: a pause of at least 2 s between requests, `Retry-After` honoured, the first 403 or 429 stops the run, a generic User-Agent that carries no personal data.
Verify `test/security/pacing.test.ts`: the helper waits, honours `Retry-After`, stops at the first 403 or 429 and writes nothing after it; the User-Agent holds no name or email.

### THREAT-IDENTITY
Asset: the author's identity. STRIDE: information disclosure.
A commit, a file or a request carries a real name or email. Control: commits are authored `bartolomeo-roberti`, `manifest.json` lists that name as the author, and the User-Agent is generic.
Verify `test/security/identity.test.ts`: the manifest author and the User-Agent match the allowed values.

Not applicable: spoofing and elevation of privilege have no component here, because nothing in the repository authenticates a caller or holds a privileged operation.
