# Our Time Capsule

**Keep the ordinary days somewhere you can revisit together.**

[简体中文](README.md) · [Changelog](CHANGELOG.md) · [Third-party notices](DATA-NOTICES.txt)

Our Time Capsule is a private photo album for two. Put visits, calls from afar, and everyday moments on a shared timeline with photos, places, and recordings.

## Features

| Feature | What you can do |
| --- | --- |
| Private access | Sign in with an email code. The owner can invite or revoke one partner. Both members can read the album and edit their own entries. |
| Shared timeline | Organize memories into time together, moments apart, and everyday life. |
| Map and globe | Read capture time and location from photo metadata or choose a city manually. Explore places and connections between calls. |
| Photos and recordings | Keep original files, generate photo previews on demand, and play M4A recordings. |
| Local backup | Download a ZIP of memories and accompanying media. Store these exports as private files. |

## Run the local demo

Install Node.js 22.19 or later and npm. From the repository root, run:

```sh
npm ci
npm run build
npm run demo
```

Open the local address printed in the terminal, sign in as `a@example.test` or `b@example.test`, and enter `123456`. The demo uses Miniflare, temporary storage, and simulated email verification. Its [stories](demo/memories.json) are fictional and all media is synthetic. Storage is removed when the demo exits cleanly.

Run `npm test` to check authentication, invitations, media access, exports, maps, and compatibility. Rebuild with `npm run build` after editing the source.

## Deploy your own album

1. Create a dedicated Descope project, enable Email OTP, configure email delivery, and select an owner email. Find the Project ID in the Descope console. See the [Descope Email OTP API](https://docs.descope.com/api/otp).
2. Copy `wrangler.json` to `wrangler.local.json` and choose a unique Worker name for your album. Keep the `ALBUM`, `PHOTOS`, and `IMAGES` bindings and SQLite class migration. Memories and media live in Durable Objects, so D1 and R2 provisioning are unnecessary. See [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/).
3. Copy `.env.example` to `.env.production`. Set `OWNER_EMAIL` and `DESCOPE_PROJECT_ID`, and set `DESCOPE_HOST` only if your Descope region requires a different hostname. To work locally against a development Descope project, use `.dev.vars` with `npx wrangler dev --config wrangler.local.json`.
4. Build and deploy from the repository root. Wrangler uploads the environment file as [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

   ```sh
   npm run build
   npx wrangler login
   npx wrangler deploy --config wrangler.local.json --secrets-file .env.production
   ```

5. Open the new Worker's HTTPS address, sign in as the owner, and invite your partner from member settings. Keep the original Worker name, bindings, and migration history when updating your own deployment.

## Stack and layout

The interface uses vanilla JavaScript, HTML, CSS, and D3 Geo. A Cloudflare Worker serves requests. SQLite-backed Durable Objects store the album and private attachments, and Cloudflare Images renders photo previews. Descope provides email OTP, esbuild bundles the app, and Miniflare runs tests and the local demo.

| Path | Contents |
| --- | --- |
| `src/` | Worker, authentication, album UI, map data, and SQLite migrations |
| `scripts/build.mjs` | Asset assembly and the Cloudflare build |
| `demo/` | Fictional dataset and local demo entry point |
| `tests/` | Integration and access tests, with synthetic fixtures |
| `vendor/` | Vendored components and their license texts |
| `wrangler.json` | Worker template for independent deployments |

## License

Original project code is available under the [MIT License](LICENSE). See [DATA-NOTICES.txt](DATA-NOTICES.txt) for the terms that apply to third-party software and map data.
