# Five Shows

A phone-first page for the latest videos and podcast episodes from Nick Fuentes, Megyn Kelly, Emily Jashinsky, Mark Halperin, and Adam Curry. Tap a card to watch or listen. Add it to your home screen and it opens like an app.

## Put it on your phone

This project is a website. It needs a public address before your phone can open it from anywhere.

1. Create a public GitHub repository named `five-shows` under `jedeacon90`, with no README of its own, and push this project to it.
2. On GitHub, open [jedeacon90/five-shows](https://github.com/jedeacon90/five-shows), then **Settings**, then **Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Open the **Actions** tab. Choose **Publish**, then **Run workflow**. The same workflow also runs on its own about every six hours.
5. When the run finishes, the site address is:

   `https://jedeacon90.github.io/five-shows/`

   GitHub also shows the address on the workflow run.

6. On an iPhone, open that address in **Safari**. Tap the Share button, then **Add to Home Screen**, then **Add**.
7. On Android, open that address in **Chrome**. Tap the menu, then **Install app** or **Add to Home screen**.

After that, a scheduled job downloads the shows about every six hours and publishes the updated list. You do not have to do anything.

Nothing here needs an API key or a paid host. GitHub Pages is free.

## What you are watching

| Person | What the app uses |
| --- | --- |
| Nick Fuentes | Rumble channel page for America First. Cozy.tv has no public feed. Rumble's own RSS address is blocked. Old fan podcast feeds are offline. |
| Megyn Kelly | YouTube long-form uploads, and The Megyn Kelly Show podcast. Shorts are left out. |
| Emily Jashinsky | After Party on YouTube and as a podcast. Her SiriusXM Megyn Kelly Wrap-Up has no separate public feed. |
| Mark Halperin | 2WAY YouTube uploads, 2WAY Tonight, and The Morning Meeting. The Shortcut, a different 2WAY show, is left out. |
| Adam Curry | No Agenda (final episode October 30, 2026), Curry & The Keeper, and We Get To Do This. Podcasting 2.0's feed refuses a download without an API key. |

The exact addresses live in `feeds.config.json`. The app also lists them under **Sources**.

## Change whose shows appear

Edit `feeds.config.json`. Each person has a list of feeds. A normal feed is a public RSS or Atom address. Nick's Rumble page uses `"parser": "rumble-channel"` because Rumble does not give this app a working RSS file.

Then download a fresh list:

```bash
python3 scripts/fetch_feeds.py
```

On the published site, run the **Publish** workflow again, or wait for the next scheduled run.

## Run it on a computer

```bash
python3 scripts/fetch_feeds.py
npm install
npm run dev
```

Open http://localhost:41731

`npm run build` writes a static site into the `out` folder. That folder is what GitHub Pages publishes.
