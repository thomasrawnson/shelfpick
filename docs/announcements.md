# Announcement card

A short message under the title on Tonight. The iPhone app, Android app and website all read
`/announcement.json` from the live website, so a message changes with a website deploy and no app build.
App versions without the card (1.3.10 and earlier) never show it.

## Send a message

1. Edit `frontend/public/announcement.json`:

   ```json
   {
     "id": "2027-01-scoresheets",
     "kind": "news",
     "title": "20 new scoresheets",
     "message": "Score more of your shelf, with totals added up for you.",
     "link": { "label": "See your stats", "path": "/stats" },
     "until": "2027-01-31"
   }
   ```

2. Run `node --test src/announcement.test.mjs` from `frontend/`. It fails if the file is not valid. The app
   shows nothing for an invalid file.
3. Merge to `main`, then deploy the website by the usual approved manual deploy (`production-runbook.md`).
   This also publishes any other website changes on `main`, so check what is waiting first.

To take a message down, set the file to `null` and deploy again.

| Field | Needed | Meaning |
|---|---|---|
| `id` | Yes | New for every message. Someone who dismissed an id never sees that id again. |
| `kind` | Yes | `news`, `update` or `service` (something is broken or slow). |
| `title` | Yes | Up to 40 characters. |
| `message` | Yes | Up to 120 characters, plain text. |
| `link` | No | A label of up to 24 characters and the path of a screen in the app. Not for `update`, which links to the store. |
| `until` | No | Last day to show it, `YYYY-MM-DD`, in the reader's time zone. |
| `platforms` | No | Any of `ios`, `android`, `web`. Everyone if left out. |
| `beforeVersion` | For `update` | Only app versions older than this see it. |

An `update` never shows on the website. Send one only when the new version can be downloaded; if one store is
behind, use `platforms`.

## How it behaves

- The app checks when Tonight opens and when the app comes back to the front.
- Dismissing, or following a `link`, hides that id on that device. An `update` stays until dismissed or updated.
- With no connection or an unreadable file, no new message appears.
- It is not a push notification. The request carries no account details, and nothing is recorded.
