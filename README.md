# ldomenichelli.github.io
My personal website at https://ldomenichelli.github.io/

## Updating publications

Edit `tools/publications.json` and run `python3 tools/update-publications.py`.
The script rebuilds the individual pages, bibliography, publication lists,
search entries, sitemap and research guide in both site trees. Keep each
existing slug stable so that links from notes and other websites keep working.

Run `node --test tests/publications.test.mjs` to check the metadata, downloads
and score table. The layer comparison notebook includes a copy of
`layer-scores.csv` so it can also run offline on its own.
