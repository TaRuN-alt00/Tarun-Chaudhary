# Tarun Chaudhary, case file

**Live: [tarun-chaudhary.netlify.app](https://tarun-chaudhary.netlify.app)**

A portfolio staged as an unsolved case. Vite, vanilla JavaScript, GSAP with ScrollTrigger, Lenis and WebGL shaders written for this page.

## Run it

On Windows, double-click `start.cmd`. It installs what is missing the first time and opens http://localhost:5173 in your browser. Keep its window open while you look around, and close it when you are done.

Or by hand:

```bash
npm install
npm run dev      # http://localhost:5173, updates while you edit
npm run build    # writes dist/
```

Netlify builds the site from `main`, so every push goes live by itself. The settings are in `netlify.toml`.

### Being found on Google

The `findable` plugin in `vite.config.js` writes the canonical address, the share picture (`public/share.jpg`), the facts about the person as structured data, `robots.txt` and `sitemap.xml`. It reads the address of the site from the variable `URL`, which Netlify sets for every build. Google learns about a new site fastest through [Search Console](https://search.google.com/search-console): `public/googlef9ba1262d71303e7.html` proves to it whose site this is and has to stay. Send it `sitemap.xml` once. Links from the GitHub, LinkedIn and LeetCode profiles to the site help more than anything on the page.

## Where the notes arrive

Visitors write a note on the last page and it comes straight to you. They need no mail account and do not have to say who they are.

- **On localhost** each note is added to `notes/inbox.txt` in this folder.
- **On the live site** Netlify collects them. This has to be switched on once:
  1. In Netlify open the site, then Forms, and choose **Enable form detection**.
  2. Deploy again. Netlify only looks for forms during a deploy.
  3. Notes then appear under **Forms**, in the form called `note`.

If sending ever fails, the visitor is told and keeps what they wrote.

## Change the content

All text is in `index.html`.

- **Timeline dates**: find `<!-- 4. The timeline.` Each moment is one `<li>`, and the first line in it is its date. The small pictures inside the watch follow the same order, so if you add or move a moment, `public/watch/*/scenes.webp` (four across, two down) has to change with it.
- **A project**: each one is an `<article class="exhibit">`. `data-x`, `data-y` and `data-r` place its photograph on the wall, which is 4800 by 3046 units.
- **A recording**: replace `public/evidence/<name>.mp4` (800 by 500, no sound) and its first frame, `<name>.webp`.
- **Music**: put your own MP3 at `public/audio/theme.mp3`. Any length works, because the page cuts the silence and joins the end to the beginning. Use only a track you have the right to put on a website. Its speed in each part of the page is set in `src/main.js`, at "The music's speed in each room", and how loud everything is by `VOLUME` in `src/scenes/sound.js`. The music starts with the loading screen where the browser allows it. Most browsers keep a page silent until the first click, tap or key. For them the loading screen shows a button, "Open the case", and the film and the music start together with that tap.
- **Tools**: find `<!-- 5. The tools`. There are five stops, one for each chess piece, and the camera in `public/chess` stops five times, so keep the number at five. `near.webp` holds the depth of each picture and belongs to exactly these 69.
- **The opening**: the question "Who is he?", said fast over the first half second of a film of 3.5 seconds without sound, on every visit. The film goes first on the line and the page is fetched while it plays. If it has not come after five seconds (`PATIENCE`), the page opens without it. The films are in `public/opening`: `wide` for laptops and `tall` for phones, each with a `-light` version for slow connections and an `.av1` version for browsers that can play it. Everything about it is in the `opening` block of `index.html`. The words follow the first cuts through `--at`. The link in the footer plays it again.
- **Fingerprints**: the five hidden facts are at the top of `src/scenes/lamp.js`.

## How it is put together

| File | What it does |
| --- | --- |
| `src/main.js` | One clock for scroll, animation and every scene |
| `src/scenes/eye.js` | The eye, a fragment shader with no image files |
| `src/entry.js` | The first file: lets the film load first, then fetches the rest |
| `src/listen.js` | Starts the sound as early as the browser allows, asks for a tap where it does not, and holds the sound button |
| `src/styles/below.css` | Letters that are first needed below the first screen, asked for last |
| `src/scenes/burn.js` | The burning photograph |
| `src/scenes/wall.js` | The evidence wall: camera, strings, recordings |
| `src/scenes/watch.js` | The pocket watch, loaded only when the visitor gets near it |
| `src/scenes/chess.js` | The walk along the chess board. Works out the pictures between the stored ones, so it glides |
| `src/scenes/lineup.js` | The five identities and the light that moves over them |
| `src/scenes/sound.js` | The music and every effect. On until the visitor turns them off, and that choice is remembered |
| `src/note.js` | The note form |
| `src/scenes/envelope.js` | The sent note folds, goes into the envelope and is sealed there |
| `src/scenes/lamp.js` | The UV lamp and fingerprints |

The watch and the five scenes are 3D models made for this page. They were photographed once per lamp, and the shaders mix those photographs, which is why the light really moves over them.

## Where the pictures come from

- **The opening film** is real footage from [Pexels](https://www.pexels.com/license/), free to use on websites without credit. Clips: 29569586, 856199, 6980931, 33528546, 8382679, 6276978, 6100411, 8369883, 3831742, 10482317, 8428296, 5245970, 7298096.
- **The chess set and the great door** are scans from [Poly Haven](https://polyhaven.com/license) (`chess_set`, `large_castle_door`), CC0.
- **The man on the front page** (`public/figure`) is Tarun's own photo, cut out and printed in black and white. The hat was modelled for this page.
- **The drone** in the line-up was modelled for this page.
- **The envelope** (`src/envelope`) comes from a picture Tarun supplied. The picture was laid flat, the two corners it cut off were completed from its own paper, and it was taken apart into its inside, flap, front, string and wax, so that a note can really go into it. The brass stamp was modelled for this page.

## Speed

Images load lazily, recordings load one ahead and only one plays at a time, and every scene stops drawing when it is off screen. The opening film ends on any key, click or scroll, waits for a slow connection but not for a dead one, and is never shown to visitors who ask for reduced motion. Those who ask for reduced motion get a still page with the same content. Without WebGL the text and photographs remain.
