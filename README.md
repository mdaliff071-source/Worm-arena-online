# Worm Arena Online

A browser-based worm arena with Canvas rendering, mobile dynamic touch steering, PC mouse steering, boost, minimap, live leaderboard and a Cloudflare Worker + Durable Object WebSocket backend.

## Important deployment truth

The project is supplied with a real multiplayer backend implementation, but no server is deployed by this ZIP. The five region choices are room labels, not five physically deployed regional data centres. Until endpoints are configured, the menu correctly reports **Server not deployed** instead of pretending to connect.

A single Cloudflare deployment provides one Worker endpoint and Durable Object room instances. To provide genuinely separate regional infrastructure, deploy separate instances in supported Cloudflare locations/platforms and configure each real WSS endpoint in `public/server-config.js`. Cloudflare Durable Object placement is not a guaranteed user-selectable IP/port per room. Use the HTTPS/WSS hostname and port 443; do not invent IPs.

## Deploy on Cloudflare

1. Install Node.js on a computer or use a supported terminal environment.
2. In this project folder run:
   ```sh
   npm install
   npx wrangler login
   npm run deploy
   ```
3. Wrangler prints the deployed `workers.dev` URL.
4. Test `https://YOUR-WORKER.workers.dev/health`. It should return JSON with `ok: true`.
5. Edit `public/server-config.js` and set the endpoint for the deployed region, for example:
   ```js
   window.WORM_SERVER_ENDPOINTS = {
     asia: "wss://YOUR-WORKER.workers.dev/ws?region=asia",
     europe: "",
     "middle-east": "",
     "north-america": "",
     "south-america": ""
   };
   ```
6. Deploy again with `npm run deploy`.
7. Open the site on two separate devices, choose the same configured region, enter different nicknames and press Play.

## Controls

- Mobile: touch and drag on the arena to steer; hold BOOST.
- PC: move mouse to steer; hold Space to boost.
- Fullscreen is available in the main menu.

## Notes

- Static frontend is served by the Worker Assets binding.
- `/health` is a health endpoint.
- `/ws?region=asia` connects to a Durable Object room named for that region.
- Food, movement, score, boost state and snapshots are managed server-side.
- This is a starter production architecture, not a claim of completed load, security or two-device acceptance testing. Before a public YouTuber launch, run multi-device tests and add rate limiting, moderation, abuse protection, persistence, analytics and capacity testing.
- The initial collision model is intentionally lightweight; it should be tuned with real gameplay testing before a large public launch.
