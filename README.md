# REFRAY

REFRAY is a Vite and Three.js studio website. The main experience is `refray-hero.html`.

## Local development

Install Node.js 22 or newer and run `npm ci`, then `npm run dev`.

## GitHub Pages

Push to `main` to build and publish the site with GitHub Actions. The deployment workflow builds the REFRAY experience into the Pages root and sets asset URLs for this repository path.

The contact form posts to `/api/contact`. GitHub Pages hosts static files only, so form delivery needs a separately hosted API. Other site sections remain available without it.
