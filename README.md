# ShowFinder Dashboard

A responsive TV show discovery dashboard built with plain HTML, CSS and JavaScript. It searches the public [TVmaze API](https://www.tvmaze.com/api), lets you save shows to a Favorites list, and keeps that list in `localStorage` so it survives a page refresh.

**Live demo:** https://wansabrinazaidi.github.io/showfinder-dashboard/

## Features

- Async `fetch()` with `response.ok` checks, loading skeletons, and a friendly error state with retry
- Data-First architecture: one central `state` object and a single `render()` function
- Save and remove favorites through event delegation, with a live counter badge
- Favorites persisted with `JSON.stringify()` and safely rehydrated with `JSON.parse()`
- Search as you type, quick searches, genre filters and sorting
- Details dialog, undo notifications, favorites insights, and a light/dark theme toggle

## Run locally

Open `index.html` in a browser. No build step or API key is needed.
