# Crowd Management System

A venue operations dashboard for live occupancy, historical trends, demographics, and visit-level entry and exit records.

## Run locally

Use Node.js 22.12+.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Sign in with a staging account supplied separately, or choose **Explore demo** to try the same screens with sample data. The session stays in memory. Reloading the app asks you to sign in again.

## Build and host

```sh
npm run build
npm run preview
```

Serve the contents of `dist/` on any static HTTPS host. The app uses relative asset paths and hash navigation, so it can run from a subdirectory without a server rewrite. It uses the staging API by default. To target a different environment, set `VITE_API_URL` to the API origin before building and configure that backend to allow the frontend origin over REST and Socket.IO. Browser settings under `VITE_*` are public.

## How to use it

- **Overview** shows live site occupancy, today's entry count, and today's average dwell time. Footfall and dwell compare today with the same elapsed interval yesterday in the site's timezone. Live occupancy compares the latest live value with yesterday's corresponding hourly average when both are available.
- **Date range** changes the charts on Overview and the query interval on Crowd entries. **Refresh** reloads the current view.
- **Crowd entries** requests one page at a time and shows an **On site** label for records without an exit timestamp.
- **Venue** switches between sites available to the signed-in account, including the timezone used in query ranges and on screen.
- **Live alerts** show recent site-specific zone entries and exits. The live occupancy count appears after the first site-specific socket event.

## Integration

The frontend uses the staging login, site list, and analytics endpoints. Socket.IO authenticates with the session token in the handshake and consumes `live_occupancy` and `alert` events. The client validates and filters events by the selected site. REST and Socket.IO share the configured API origin. [Staging Swagger](https://hiring-dev.internal.kloudspot.com/api-docs/)

The UI adapts Astryx's Split Login, Sidebar Shell, Dashboard, and Table Page templates. Recharts renders the analytic charts. [Astryx templates](https://astryx.atmeta.com/templates)
