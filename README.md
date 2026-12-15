# Crowd Management System

A venue operations dashboard for live occupancy, historical trends, demographics, and visit-level entry and exit records.

## Try the assessment

Open the [live app](https://crowd-management-system-demo.pages.dev/) and choose **Explore demo** to see sample zone readings and recent alerts immediately. Change the chart date range, then choose **Review open visits** and select a visitor to inspect the record. Use the staging account shared with the assessment to try the same workflows against the API and live feed.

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

Run `npm run analyze` to generate a local `bundle-report.html` with module sizes and estimated gzip and Brotli costs.

## How to use it

- **Overview** shows live site and zone occupancy, today's entry count, and today's average dwell time. Footfall and dwell compare today with the same elapsed interval yesterday in the site's timezone. Live occupancy compares the latest live value with yesterday's available hourly average for that interval. The Today chart shows both hourly series when they overlap.
- **Audience breakdown** averages the hourly demographic buckets returned by the API. Its percentages describe the people present in those readings.
- **Date range** changes the charts on Overview and the query interval on Crowd entries. Expand the data table beneath either time series to inspect the values in venue time.
- **Refresh** keeps the current snapshot visible while fetching new data. Metrics and charts become ready as their requests finish. Failed panels and prior-day comparisons have their own retry controls. New movement alerts can refresh the Overview at most once every 30 seconds.
- **Crowd entries** requests one page at a time. The open-visits filter applies to the displayed page and finds records without a recorded exit. Select a visitor to see precise local timestamps, recorded dwell time, and the zone when available. **Download page CSV** exports the visible rows with UTC timestamps.
- **Share a view** by copying the address bar. The URL restores the venue, date range, and supported visits filters and pagination after sign-in.
- **Appearance** follows the device by default. Choose Light or Dark from sign-in or the workspace to save a preference in this browser.
- **Venue** switches between sites available to the signed-in account, including the timezone used in query ranges and on screen.
- **Live alerts** show severity and an unread count for the selected venue. You can mark individual alerts read or unread, mark all as read, or clear the list. The workspace keeps the latest 50 alerts per visited venue for the current session. It deduplicates recent events across reconnects and announces new high-severity alerts through an accessible status message.
- **Live occupancy** appears after the first site-specific socket event. Reading timestamps use the venue's timezone. After a disconnect, each retained count stays marked as last known until a new reading arrives for that site or zone.

## Integration

The frontend uses the staging login, site list, and analytics endpoints. Socket.IO authenticates with the session token in the handshake and consumes `live_occupancy` and `alert` events. The client validates and filters events by the selected site. REST and Socket.IO share the configured API origin. [Staging Swagger](https://hiring-dev.internal.kloudspot.com/api-docs/)

The UI adapts Astryx's Split Login, Sidebar Shell, Dashboard, and Table Page templates. Recharts renders the analytic charts. [Astryx templates](https://astryx.atmeta.com/templates)

Sign-in loads separately from the workspace and its live and analytics clients. The Overview loads the chart library separately so metrics and chart data tables can appear while the plots load.
