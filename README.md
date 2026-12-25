# Will my channel qualify?

**Open it:** https://offscreenhqonline.github.io/will-my-channel-qualify/

A free tool for YouTube's Partner Program entry numbers, which change on 1 February 2027. Enter a channel and it shows where the channel stands on subscribers and watch hours, the pace it needs, and the date it gets there at its current pace. It also makes a picture of the result to share.

![Will my channel qualify?](assets/screenshot.png)

- **Free, no sign-up, no server.** Everything runs in your browser. You use your own free YouTube API key, or no key at all.
- **Your data stays with you.** The key, the saved checks and the numbers you type are kept in your browser only. The page talks to YouTube's API and to nothing else. The code is all here to check.
- **Exact when you want it.** YouTube does not publish watch hours, so from public data the page can only estimate them. Type the figures from YouTube Studio and the standing is exact (a date still assumes the current pace carries on).

**An estimate, not a decision. Not affiliated with YouTube or Google.** The page works out dates from the numbers it is given. Reaching the numbers lets a channel apply; YouTube reviews every channel before it can earn.

## The numbers it checks

As read on YouTube Help on 25 December 2026. The page quotes each source word for word.

| | Subscribers | Watch hours, last 365 days | or Shorts views, last 90 days |
|---|---|---|---|
| Ads and Premium revenue, new creators from 1 February 2027 | 1,000 | 8,000 | 20 million |
| Ads and Premium revenue, until 31 January 2027 | 1,000 | 4,000 | 10 million |
| Fan funding tier (unchanged), plus 3 public uploads in the last 90 days | 500 | 3,000 | 3 million |

Sources: [Changes to the YouTube Partner Program](https://support.google.com/youtube/answer/12843009), [YouTube Partner Program overview & eligibility](https://support.google.com/youtube/answer/72851), [Overview of the expanded YouTube Partner Program](https://support.google.com/youtube/answer/13429240). YouTube can change these pages; check them for the current wording.

For channels already in the program, YouTube's page says: "If you are already in YPP, your status is not impacted by this update." It does not say which ad numbers apply to a channel that joined through the fan funding tier. YouTube's pages do not say how an application sent before 1 February 2027 and still in review on that date is treated, and this page does not guess.

## Use it

1. Open the live page, or download the files and open `index.html` in a browser (double-click works), or put them on your own static host (see Hosting below).
2. **See an example** shows the page with made-up numbers, so you can look before you paste anything.
3. **With a key:** paste your own YouTube Data API v3 key (the page explains how to get a free one). Then enter a channel: `@handle`, `youtube.com/@handle`, `/channel/UC…`, `/user/…`, `/c/…`, a video, Shorts or live link, or a bare handle.
4. **Without a key:** choose "Type your numbers from YouTube Studio" and fill in what you have. Subscribers and the 365-day watch hours give the standing; the two 28-day figures give the pace and the date.
5. Pick which numbers to check against: the new ones, the ones that apply until 31 January 2027, or the fan funding tier.
6. After a channel check, add your Studio numbers on top. Whatever you type replaces the estimate; the rest stays public data.
7. **Check again in a few days.** Each check is saved in your browser. Checked again between 3 and 60 days later, the page measures the pace from the subscribers and views actually gained in between.
8. **Picture of the result** is a 1080 by 1350 PNG drawn in your browser. Download it or copy it. The channel name can be left off.

## How it works out a date

**Watch hours are a rolling total.** YouTube counts the last 365 days, so every day the oldest day drops out as a new one comes in. A channel earning 10 hours a day can never hold more than 3,650. Holding 8,000 takes about 22 hours a day; holding 4,000 takes about 11. The date shown is the first day the rolling total reaches the target if the current pace carries on. If the pace is too low the page says where the total levels off instead of giving a date.

**Subscribers** are a plain running count: the gap divided by the pace.

**Both have to be there on the same day.** If the hours would fade back under the target before the subscribers arrive (or the other way round), the page does not call it on pace.

Worked example (the one on the page): 612 subscribers gaining 56 every 28 days, 2,140 watch hours in the year with 420 of them in the last 28 days. Subscribers reach 1,000 in about 194 days. Watch hours run at 15 a day, which levels off at 5,475: short of 8,000, however long it runs. The old 4,000 would be reachable at that pace, but not by 31 January.

With your Studio numbers the pace is your last 28 days. Hours older than that are taken as evenly spread over the rest of the year, because the page cannot see when they were earned. A channel under a year old keeps all its hours until they turn 365 days old, which the page allows for.

## What the public estimate assumes

Without your Studio numbers, each public long-form video and finished live stream is credited with its views times an assumed watch time.

| | Cautious end | Middle (shown) | Generous end |
|---|---|---|---|
| Share of a video the average view watches | 20% | 35% | 50% |
| Most watch time counted per view | 4 minutes | 8 minutes | 12 minutes |
| Share of a two-year-old video's views that fell in the last 365 days | 16% | 29% | 50% |

A video published in the last 365 days has all its views counted. An older one has a share counted that shrinks with its age, because public data has no daily history. These are this page's own assumptions; YouTube publishes no such figures. When the target sits inside the range, the page says the answer is too close to call from public data and points to the Earn tab.

Also from public data: the first guess at the subscriber pace is lifetime subscribers per view, times the estimated views a day over the last 90 days. It is rough. Public subscriber counts are rounded once a channel passes 1,000. Shorts watch time does not count towards watch hours, so Shorts are left out of the hours; the Shorts route uses only the Earn tab figure you type, because public Shorts views are higher than the engaged views YouTube counts.

The page reads up to the newest 500 long-form videos, 200 live streams and the Shorts of the last 90 days. It says so when a channel has more.

## What it does not check

The monetization policies, Community Guidelines strikes, the country, 2-Step Verification, advanced features access and the AdSense account, all of which YouTube also requires. Meeting the numbers is a ticket to apply, not an acceptance.

The Shorts route is not projected: a date that leans on it assumes the Shorts views hold. Every date is worked out from the day the numbers were read, and the page switches to the new numbers on 1 February in your own time zone (YouTube's pages do not say which time zone counts).

## Privacy

No server, no analytics, no build step. The page talks only to `www.googleapis.com` (data) and `yt3.ggpht.com` / `yt3.googleusercontent.com` (channel pictures). The key, the saved checks and your typed numbers stay in your browser's localStorage. The picture is drawn in your browser and goes only where you put it. A Content-Security-Policy blocks any other scripts and connections.

A channel check costs about 6 API units for a small channel and up to about 50 for a very large one, of the free 10,000 a day. Saving a key makes one 1-unit test call. Old `/c/` links that are not also handles fall back to a search (100 units).

## Hosting

Anything saved by the page (the key included) can be read by other pages on the same web origin. If you host it, give it its own origin (your own domain or subdomain), or only share an origin such as `username.github.io` with pages you wrote yourself. Restrict your YouTube key to the YouTube Data API v3 and, when hosted, to your site's main address followed by `/*`, such as `https://name.github.io/*` (an HTTP referrer restriction). Use the main address only: the page tells YouTube which site it is on, not the full address of the page.

## Files

`index.html`, `style.css`, `app.js` (the page) and `calc.js` (the sums, with no page or network code). `node --test tests/` runs the tests for the sums. The picture's headline uses Oswald, bundled under the SIL Open Font License (`assets/fonts/OFL.txt`). The code is MIT licensed.

Made by Offscreen (@offscreenhq)
