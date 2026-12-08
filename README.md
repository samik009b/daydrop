# Daydrop

A mobile-first temporary inbox. Plain HTML, CSS and JavaScript. No dependencies, accounts, analytics, history or backend.

## Install

1. Upload the seven application files to a GitHub Pages repository (or another HTTPS static host).
2. Open the site online in Chrome on Android. Wait for the initial page to load, then use the browser menu to install the app or add it to your home screen.
3. Open the installed app and test it in airplane mode.

For desktop development, run `python3 -m http.server 8080` in this directory and open `http://localhost:8080`. Directly opening index.html as a file does not install the offline service worker.

## Behaviour

- Each task contains a description, chosen due date/time and an internal creation timestamp and ID.
- Tasks are sorted by due date. Tap the × to permanently remove a task.
- Every task expires 24 hours after creation, regardless of its due date. If the app is closed or suspended, expired tasks are removed the next time it opens or resumes.
- The due date defaults to one hour ahead and may be changed before saving. No editing after creation.
- Data stays in this site's localStorage. Clearing site data or uninstalling with data removal can erase tasks. There is no sync or backup.
- The service worker caches only application files. No network is necessary after caching succeeds.
