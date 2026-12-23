# Journal 3: Frontend Development and User Experience

## Structure

- [App.jsx](../../client/src/App.jsx) defines the routes. Each page is loaded on demand, which replaced a single 836 kB script.
- `AuthContext` holds the user, and `ToastContext` the notifications.
- `ProtectedRoute` sends signed-out visitors to the sign-in page.
- All requests go through [api.js](../../client/src/services/api.js), which adds the token and turns errors into readable messages.

## Screens

| Screen | Purpose |
| :--- | :--- |
| Landing, sign-in, registration | Public entry. The landing page's sample figures are labelled as illustrative |
| Dashboard | Totals, availability, active incidents, recoveries, trends, recent checks |
| My Projects | Add, edit, pause, check now, delete, search, filter, sort |
| Project details | Uptime, response trend, incidents, paged history |
| Monitoring | All checks, by project and status |
| Incidents | Active and resolved, with stage and timeline |
| Status pages | Create, edit, disable and delete public pages |
| Analytics | 24-hour, 7-day and 30-day availability, response times, comparison, export |
| Settings | Profile, alert preferences, compact tables, sign out |

![Dashboard](../../screenshots/02-dashboard.png)

## Showing state honestly

- **No invented data.** An empty account shows an empty state with a next step, not sample charts.
- **Loading, empty and error are different states.** Skeletons are shown while loading. Filters with no matches say so, instead of "you have no projects".
- **Live and past statuses look different.** The dot pulses on a project's current status and stays still in history tables. A paused project shows `PAUSED`, because its last known status may be out of date.

![Projects](../../screenshots/03-projects.png)

## Motion

Page changes, dialogs, menus and toasts use short transitions of 0.15 to 0.2 seconds. `MotionConfig reducedMotion="user"` and a CSS rule turn them off for people who ask their system for less motion.

## Responsive design

The sidebar becomes a slide-in menu below 1024 pixels, cards stack, and wide tables scroll inside their own container. A browser test opens eight pages at 375 pixels wide and fails if any of them scrolls sideways.

## Problems found and fixed

- A sleeping server takes about a minute to wake on free hosting, but requests gave up after 15 seconds. The limit is now 90 seconds, and the page wakes the server as soon as it opens.
- Any network error at startup signed the user out. Now only a rejected token does.
- Search sent two requests for every key pressed. It now waits for typing to pause.
- A public status page said "All Monitored Services Operational" while services were degraded.
- Pausing a project and editing a status page worked in the API but had no buttons, and the compact-table setting did nothing. All three now work.

## Still open

- Pages refresh on navigation or by button, not live.
- Tested in Chrome only, and not with a screen reader.
