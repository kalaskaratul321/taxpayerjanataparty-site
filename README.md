# taxpayerjanataparty-site


Source for [taxpayerjanataparty.org](https://taxpayerjanataparty.org/), a one-page site (HTML, CSS, vanilla JS) served by a small Node.js server (`server.js`) on Hostinger, which also runs the visitor counter.
Downloaded from the live site on 2 Dec 2026.

## What the site is built on

It is **Firebase Hosting** (Google), not Google Sites. The response headers show
`x-fh-requested-host` and the 404 page is Firebase's default one. Firebase is
serving a plain static site: HTML, CSS and vanilla JavaScript, with no framework
and no build step. So this folder **is** the full source code, not just a copy of
the pages.

Links inside the site are already relative (`styles.css`, `images/logo.png`,
`index.html`), so you can open `index.html` straight from disk and it works.
Only the Google Fonts need internet; without it the browser uses a fallback font.

## Files

| File | Purpose |
|---|---|
| `index.html` | The whole one-page site (vision, manifesto, join form, visitor widget) |
| `thank-you.html` | Page shown after the join form is sent |
| `styles.css`, `script.js` | Styling, mobile menu, footer year |
| `visitor-stats.js` | "Visitor Insights" widget |
| `images/logo.png` | Logo (1024x558, 580 KB) |
| `robots.txt`, `sitemap.xml` | SEO |
| `404.html` | Firebase's default "Page Not Found" page |
| `server.js`, `package.json` | Node.js server: serves the site and the visitor counter API (`/api/visitor`) |

## Visitor counter on Hostinger

`server.js` uses only Node built-ins, so there is nothing to install. It:
- serves the site files (and hides `server.js`, `package.json` and dotfiles),
- answers `GET /api/visitor` with the totals and `POST /api/visitor` to count a visit,
- looks up the visitor's country and city on the server (ipwho.is, then ip-api.com),
- saves the counts to `~/tjp-data/visitor-stats.json`, outside the deployed folder,
  so a new deploy does not reset them. Set `VISITOR_DATA_FILE` to use another path.

Hostinger build settings for this site: app type **Other**, entry file **server.js**,
Node 22, no build command, no output directory.

Run it locally with `node server.js` and open http://localhost:3000.

## What did not carry over by itself (notes from the move)

1. **Join form.** It posts to formsubmit.co, not Google, so it keeps working on any host.
   The redirect after submit is hard-coded to `https://taxpayerjanataparty.org/thank-you.html`,
   which is fine once the domain points to the new host.
2. **Visitor Insights widget.** (Now fixed by `server.js`, see above.) It used to need a Netlify function plus Netlify Blobs storage.
   On Firebase today that function does not exist, so the widget falls back to
   `api.countapi.xyz` (that service has shut down) and `https://ip-api.com` (the free
   tier is HTTP only, HTTPS needs a paid key). In practice the widget is broken on the
   current site. It will work again only on **Netlify**. On any other host, remove the
   section or replace it with a real analytics tool (Cloudflare Web Analytics or
   Google Analytics, both free).
3. **404 page** is Firebase's generic one. Replace it with a branded page if you like.
4. **Security note:** Firebase is publishing the whole project folder, so
   `package.json`, `netlify.toml` and the function source are publicly downloadable
   today. Nothing secret is in them, but on the new host put the site files in a
   `public/` folder, or exclude those files.

## Where to host (all free for a site this size)

### Option A: Netlify (recommended, the site was written for it)
The visitor counter works only here.
1. Push this folder to a GitHub repo.
2. app.netlify.com, then Add new site, then Import from Git, then pick the repo.
   Build command and publish folder come from `netlify.toml`.
3. Site settings, then Domain management, then Add custom domain `taxpayerjanataparty.org`.
4. DNS at your domain registrar:
   - `A` record `@` to `75.2.60.5`
   - `CNAME` record `www` to `<your-site>.netlify.app`
   (Or move nameservers to Netlify DNS.) HTTPS is issued automatically.

Quick test without Git: `npm i -g netlify-cli && netlify deploy --prod` from this folder.

### Option B: Cloudflare Pages (fastest CDN, free analytics)
1. dash.cloudflare.com, then Workers and Pages, then Create, then Pages, then upload this
   folder (or connect the GitHub repo). No build command, output folder `/`.
2. Custom domains, then add `taxpayerjanataparty.org`. Easiest if the domain's
   nameservers move to Cloudflare (free); it then creates the records for you.
3. Remove the Visitor Insights section and turn on Cloudflare Web Analytics.

### Option C: GitHub Pages
1. Create a public repo, push these files to `main`.
2. Settings, then Pages, then Deploy from branch `main` / root.
3. Add a file named `CNAME` containing `taxpayerjanataparty.org`.
4. DNS: four `A` records for `@` to `185.199.108.153`, `185.199.109.153`,
   `185.199.110.153`, `185.199.111.153`, and `CNAME` `www` to `<username>.github.io`.
5. Settings, then Pages, then tick Enforce HTTPS once the certificate is ready.
   Remove the visitor widget here too.

## Switching over safely
1. Deploy to the new host and check it on its free URL (`*.netlify.app`, `*.pages.dev`, `*.github.io`).
2. At the registrar, remove the old Firebase `A`/`TXT` records and add the new ones above.
3. Wait for DNS (minutes to a few hours), confirm HTTPS works, send a test form.
4. Only then, in the Firebase console, Hosting, remove the custom domain (or run `firebase hosting:disable`).
