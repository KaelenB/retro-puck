# Custom images: asset store contract

The **Custom** image source shows team logos and player portraits from retro-puck's own asset
store. Images are meant to come from an image-generation job (for example on a local GPU), which
asks the API what is missing, makes images and pushes them back. Settings also has a manual
upload for team logos.

Images are stored as files in the API's `ASSETS_DIR` (on the OptiPlex, the `assets` Docker
volume mounted at `/data/assets`). They are not in git and not in Postgres. A subject with no
custom image shows the original retro art.

## Authentication

Every call needs the admin key, like the rest of the API:

```
Authorization: Bearer $RETRO_PUCK_ADMIN_KEY
```

Base URL: `https://retro-puck.kaelenb.duckdns.org/api` from outside, or `http://localhost:8095/api`
on the OptiPlex itself.

## Subjects and ids

| Kind     | Id                                       | Notes                                    |
| -------- | ---------------------------------------- | ---------------------------------------- |
| `team`   | NHL team id (`teamId`, e.g. 22)          | Stable across renames and new tri-codes. |
| `player` | NHL player id (`playerId`, e.g. 8478402) | Same id as the NHL API and NST links.    |

Ids, not tri-codes, name the files, because a franchise can change its tri-code. The missing
list below gives the tri-code, name and seasons for prompts.

## Endpoints

### `GET /assets/missing?kind=team|player&limit=100&offset=0`

Subjects without a custom image, newest teams first (players by id). `limit` is 1 to 500.

```json
{
  "kind": "team",
  "total": 41,
  "items": [
    {
      "id": 22,
      "name": "Edmonton Oilers",
      "code": "EDM",
      "firstSeason": 19791980,
      "lastSeason": 20242025
    }
  ]
}
```

For players, `code` is the position (`C`, `L`, `R`, `D`, `G`) and the seasons are the first and
last with games loaded (null if none yet). Page with `offset` until `items` is empty; the list
shrinks as images arrive, so a generator can simply loop on `offset=0`.

### `PUT /assets/{kind}/{id}`

Body: the raw image bytes (not multipart). The format is read from the bytes; send a matching
`Content-Type`.

- Formats: PNG, WebP, JPEG or SVG. PNG or WebP with a transparent background is best.
- Size: at most 1 MiB (1,048,576 bytes); larger bodies get `413`.
- Team logos: square, 512 x 512 px recommended, the mark centred with a little padding. They
  are drawn at 28 to 88 px on a cream or navy background, so keep shapes bold.
- Player portraits: 3:4 portrait, 600 x 800 px recommended, head and shoulders, face in the
  upper third. They are cropped to a 3:4 card and to a circle in lists.
- A new upload replaces the old one, whatever its format.
- Keep generated art original: no real team or league logos, wordmarks or player likenesses
  copied from photos.

Responses: `201 {"kind":"team","id":22,"format":"png","bytes":48213}`, `400` bad kind or id,
`401` wrong key, `413` too large, `415` not an image.

### `GET /assets`

Ids that have a custom image, and each image's current version:

```json
{
  "team": [10, 22],
  "player": [8478402],
  "versions": { "team": { "10": "svg-1a2-m3k9…", "22": "png-…" }, "player": { "8478402": "png-…" } }
}
```

A version changes whenever the image is replaced. The index is sent with an `ETag` and
`Cache-Control: private, no-cache`, so a client that sends `If-None-Match` gets a `304` until
something changes.

### `GET /assets/{kind}/{id}?v={version}`

The image, with its content type (`404` if none). Served with a no-script Content Security
Policy, an `ETag` (the version in quotes) and `Last-Modified`.

- With `v` set to the current version from the index: `Cache-Control: private,
max-age=31536000, immutable`. The browser keeps it and never asks again; a replaced image
  has a new version and so a new URL. This is what the web app uses.
- Without `v`, or with an old one: `Cache-Control: private, no-cache`, and `If-None-Match`
  gets a `304`.

Responses are `private` because they need the admin key: the browser may cache them, a shared
proxy may not.

### `DELETE /assets/{kind}/{id}`

Removes the image: `204`, or `404` if there was none.

## Example

```bash
API=https://retro-puck.kaelenb.duckdns.org/api
AUTH="Authorization: Bearer $RETRO_PUCK_ADMIN_KEY"

curl -s -H "$AUTH" "$API/assets/missing?kind=team&limit=5"
curl -s -X PUT -H "$AUTH" -H "Content-Type: image/png" \
  --data-binary @edmonton.png "$API/assets/team/22"
```

## Viewing

In the app, open **Settings** and choose **Custom** under "Logos and pictures". The choice is
kept in the browser. Settings also lists every team with its current logo and lets you upload,
replace or remove one by hand.
