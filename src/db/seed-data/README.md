# Bangladesh geo seed data

`geo.json` contains 8 divisions, 64 districts, and 495 upazilas.

- Source: [`bangladesh-geo-data`](https://www.npmjs.com/package/bangladesh-geo-data) v4.0.9 (MIT).
- The package uses stable dataset IDs such as `div-01`, `dis-01`, `upa-001`.
  These are stored in the `code` columns. They are **not** official BBS codes;
  replace them with a licensed BBS mapping if/when one is available.
- Regenerate with `pnpm db:seed:geo` (script added in WP1) or by re-running the
  one-off generator used to create this file.
- Do not edit individual names without checking the source; address data is
  operationally sensitive (courier routing).
