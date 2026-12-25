/* Will my channel qualify? The sums only: no page, no network, no storage.
   Loaded by index.html (as window.WMCQ) and by tests/calc.test.js (as a Node module). */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WMCQ = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
"use strict";

const DAY = 86400000;
const WINDOW = 365;          // watch hours are counted over the last 365 days
const SHORTS_WINDOW = 90;    // Shorts views over the last 90 days
const FAR = 365 * 5;         // anything further away is reported as "more than five years"
const EPS = 1e-9;

/* Entry numbers as read on YouTube Help on 25 December 2026. The page quotes the sources word for word. */
const RULES = {
  read: [2026, 12, 25],
  change: [2027, 2, 1],                                  // first day of the new entry numbers
  tracks: {
    next: {subs: 1000, hours: 8000, shorts: 20e6},       // ads and Premium revenue, new creators from 1 Feb 2027
    now:  {subs: 1000, hours: 4000, shorts: 10e6},       // ads and Premium revenue, until 31 Jan 2027
    fan:  {subs: 500,  hours: 3000, shorts: 3e6, uploads: 3, uploadDays: 90}   // fan funding tier, unchanged
  }
};

/* This page's own assumptions for turning public view counts into watch hours. YouTube publishes neither; the range is deliberately wide.
   WATCH: the share of a video the average view watches, and a ceiling in seconds.
   FADE: how a video's views pile up as it ages. Views to date are taken to grow as age to the power FADE, so 1 means a steady
   trickle for ever and smaller numbers mean most views came early. It decides how many of an older video's views fell inside a window. */
const WATCH = {low: [0.20, 240], mid: [0.35, 480], high: [0.50, 720]};
const FADE = {low: 0.25, mid: 0.5, high: 1};
const LEVELS = ["low", "mid", "high"];
const RECENT = 90;           // the stretch the first guess at a pace is read from
const MIN_SPAN = 7;          // a channel newer than this is treated as this old, so one good first day is not read as a steady pace

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const num = v => typeof v === "number" && Number.isFinite(v);

/* ---------- Calendar days (whole local days, so daylight saving never shifts a date) ---------- */
const dayNumber = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY);
const dayOf = date => dayNumber(date.getFullYear(), date.getMonth() + 1, date.getDate());
function dateOfDay(n) { const u = new Date(n * DAY); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()); }

/* Where today sits against the change: daysLeft counts the days from today to 1 Feb 2027. */
function phase(today) {
  const changeDay = dayNumber(...RULES.change);
  return {changeDay, lastOldDay: changeDay - 1, daysLeft: changeDay - today, before: today < changeDay};
}

/* ---------- Typed numbers ---------- */
/* "1,234", "1 234", "12,34,567", "2.1K", "1.234,5" and "0.5" all read as a person means them.
   Returns null when it is not a number, or when it is negative and signed is not set. */
function parseNumber(raw, signed) {
  let s = String(raw == null ? "" : raw).trim().toLowerCase().replace(/[\s'\u00a0\u202f_]/g, "");
  let sign = 1;
  if (/^[-\u2212\u2013+]/.test(s)) { if (s[0] !== "+") sign = -1; s = s.slice(1); }
  if (!s || (sign < 0 && !signed)) return null;
  let mult = 1;
  const suffix = /^(.*\d)(k|m)$/.exec(s);
  if (suffix) { s = suffix[1]; mult = suffix[2] === "k" ? 1e3 : 1e6; }
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(s)) return null;
  const commas = (s.match(/,/g) || []).length, dots = (s.match(/\./g) || []).length;
  if (commas && dots) {                                   // the later mark is the decimal one
    const dec = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
    if (s.indexOf(dec) !== s.lastIndexOf(dec)) return null;
    s = s.split(dec === "," ? "." : ",").join("").replace(dec, ".");
  } else if (commas || dots) {
    const mark = commas ? "," : ".";
    const grouped = new RegExp("^[1-9]\\d{0,2}(\\" + mark + "\\d{2,3})*\\" + mark + "\\d{3}$").test(s);   // "0.500" is a half, not 500
    if (grouped && !suffix) s = s.split(mark).join("");   // 1,234 or 1.234 or 12,34,567: thousands marks
    else if ((commas || dots) > 1) return null;
    else s = s.replace(mark, ".");
  }
  const v = Number(s) * mult * sign;
  return Number.isFinite(v) ? v : null;
}

/* ---------- Public-data estimate ---------- */
const watchSeconds = (seconds, level) => Math.min(seconds * WATCH[level][0], WATCH[level][1]);
const zero = () => ({low: 0, mid: 0, high: 0});

/* The share of a video's views to date that fell inside the last `window` days: all of them if it is newer than that. */
function shareInside(age, window, level) {
  return age <= window ? 1 : 1 - Math.pow(1 - window / age, FADE[level]);
}

/* videos: public long-form uploads and finished live streams [{id, t: published (ms), s: length in seconds, v: views}].
   Public data has no daily history, so a video newer than the window has all its views counted and an older one a share of them.
   h365 and h90 are the hours in the last 365 and 90 days; views90 is the middle guess at views in the last 90 days. */
function estimate(videos, nowMs) {
  const out = {h365: zero(), h90: zero(), views90: 0, in365: 0, in90: 0, older: 0, olderViews: 0, olderHours: 0, firstAge: null};
  for (const x of videos || []) {
    const age = (nowMs - x.t) / DAY;
    if (!(x.s > 0) || !(x.v >= 0) || !(age >= 0)) continue;
    if (out.firstAge == null || age > out.firstAge) out.firstAge = age;
    if (age > WINDOW) { out.older++; out.olderViews += x.v; } else out.in365++;
    if (age <= RECENT) out.in90++;
    for (const k of LEVELS) {
      const h = x.v * watchSeconds(x.s, k) / 3600;
      out.h365[k] += h * shareInside(age, WINDOW, k);
      out.h90[k] += h * shareInside(age, RECENT, k);
    }
    if (age > WINDOW) out.olderHours += x.v * watchSeconds(x.s, "mid") / 3600 * shareInside(age, WINDOW, "mid");
    out.views90 += x.v * shareInside(age, RECENT, "mid");
  }
  return out;
}

/* Views gained between two checks of the same channel, turned into hours with the same watch assumption.
   before: {t, subs, lf: {videoId: views}}. A video the earlier check did not hold is counted only if it is newer than that check. */
function measured(before, videos, nowMs, subsNow) {
  const days = (nowMs - before.t) / DAY;
  const out = {days, views: 0, hours: zero(), videos: 0, subsPerDay: num(before.subs) && num(subsNow) && days > 0 ? (subsNow - before.subs) / days : null};
  const lf = before.lf || {};
  for (const x of videos || []) {
    let was;
    if (Object.prototype.hasOwnProperty.call(lf, x.id) && num(lf[x.id])) was = lf[x.id];
    else if (x.t > before.t) was = 0;
    else continue;
    if (!(x.s > 0) || !(x.v >= 0)) continue;
    const gain = Math.max(0, x.v - was);
    out.views += gain; out.videos++;
    for (const k of LEVELS) out.hours[k] += gain * watchSeconds(x.s, k) / 3600;
  }
  return out;
}

/* The saved check to measure against: the one nearest 28 days old, among those 3 to 60 days old. */
function pickBaseline(snaps, nowMs) {
  let best = null, gap = Infinity;
  for (const s of snaps || []) {
    const age = (nowMs - s.t) / DAY;
    if (age < 3 || age > 60) continue;
    if (Math.abs(age - 28) < gap) { best = s; gap = Math.abs(age - 28); }
  }
  return best;
}

/* A first guess at subscribers a day from public data: lifetime subscribers per view, times the views a day
   on the uploads of the last 90 days. Rough by nature; the page labels it so. */
function publicSubsPace(subs, lifetimeViews, recentViews, days) {
  if (!num(subs) || !(lifetimeViews > 0) || !num(recentViews) || !(days > 0)) return null;
  return subs / lifetimeViews * recentViews / days;
}

/* How many of the last 365 days the channel has had long-form videos up: 365 unless every one of them is newer.
   complete is false when the upload list was cut short, so older videos may exist. */
function spanOf(est, complete) {
  if (!est || !complete || est.older > 0 || est.firstAge == null) return WINDOW;
  return clamp(est.firstAge, MIN_SPAN, WINDOW);
}

/* ---------- Watch hours: a rolling 365-day total ---------- */
/* h = {total, recent, n, span}
     total   hours in the last 365 days
     recent  hours in the last n days of those (the current pace is recent / n)
     span    how many of the last 365 days the channel has been earning hours (365 unless it is younger)
   Hours older than the last n days are taken as evenly spread over the rest of the span. */
function tidy(h) {
  const span = clamp(num(h.span) ? h.span : WINDOW, 1, WINDOW);
  const n = clamp(h.n, EPS, span);
  const total = Math.max(0, h.total);
  const recent = n >= span ? total : clamp(h.recent, 0, total);
  return {total, recent, n, span, q: recent / n, d: span > n ? (total - recent) / (span - n) : 0};
}

/* The 12-month total t days from now, if the channel earns `pace` hours a day from today (default: its current pace). */
function rollingAt(h, t, pace) {
  const m = tidy(h), p = pace == null ? m.q : pace;
  return p * Math.min(t, WINDOW) + m.q * clamp(WINDOW - t, 0, m.n) + m.d * clamp(WINDOW - m.n - t, 0, m.span - m.n);
}

/* First day the total crosses the target, going up (dir 1) or down (dir -1). The total is straight between the breakpoints. */
function crossing(h, target, dir) {
  const m = tidy(h), pts = [0, WINDOW - m.span, WINDOW - m.n, WINDOW].filter((v, i, a) => i === 0 || v > a[i - 1] + EPS);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], ra = rollingAt(m, a), rb = rollingAt(m, b);
    if (dir > 0 ? ra < target && rb >= target - EPS : ra >= target && rb < target - EPS) {
      return rb === ra ? b : clamp(a + (target - ra) / (rb - ra) * (b - a), a, b);
    }
  }
  return null;
}

function hoursOutlook(h, target) {
  const m = tidy(h);
  const out = {have: m.total, target, pace: m.q, settle: m.q * WINDOW, hold: target / WINDOW, met: m.total >= target, days: null, slip: null};
  if (out.met) { out.days = 0; out.slip = crossing(m, target, -1); }
  else out.days = crossing(m, target, 1);
  return out;
}

/* Hours a day needed from today to stand at the target t days from now. */
function hoursPaceBy(h, target, t) {
  if (!(t > 0)) return null;
  const m = tidy(h);
  const kept = m.q * clamp(WINDOW - t, 0, m.n) + m.d * clamp(WINDOW - m.n - t, 0, m.span - m.n);
  return Math.max(0, (target - kept) / Math.min(t, WINDOW));
}

/* ---------- Subscribers: a plain running count ---------- */
function subsOutlook(have, perDay, target) {
  const out = {have, target, pace: num(perDay) ? perDay : null, met: have >= target, days: null};
  if (out.met) out.days = 0;
  else if (out.pace > 0) out.days = (target - have) / out.pace;
  return out;
}
const subsPaceBy = (have, target, t) => t > 0 ? Math.max(0, (target - have) / t) : null;

/* ---------- Which numbers the answer stands on ---------- */
/* input: {subs, publicPace, est, meas, span, studio: {subs, h365, h28, s28, shorts90}}
   Studio numbers win, then a measured change between two checks, then the public estimate.
   src says where each number came from: "studio", "measured", "public" or "none". */
function basis(input) {
  const st = input.studio || {}, est = input.est || null;
  const meas = input.meas && input.meas.days >= 3 && input.meas.days <= 60 ? input.meas : null;
  const out = {src: {}, subs: null, subsPerDay: null, hours: null, range: null, shorts90: num(st.shorts90) ? st.shorts90 : null, average: false};

  if (num(st.subs)) { out.subs = st.subs; out.src.subs = "studio"; }
  else if (num(input.subs)) { out.subs = input.subs; out.src.subs = "public"; }
  else out.src.subs = "none";

  if (num(st.s28)) { out.subsPerDay = st.s28 / 28; out.src.subsPace = "studio"; }
  else if (meas && num(meas.subsPerDay)) { out.subsPerDay = meas.subsPerDay; out.src.subsPace = "measured"; }
  else if (num(input.publicPace)) { out.subsPerDay = input.publicPace; out.src.subsPace = "public"; }
  else out.src.subsPace = "none";

  const span = num(input.span) ? clamp(input.span, 1, WINDOW) : WINDOW;
  /* the recent stretch of public data: a measured gain if there is one, else the estimate for the last 90 days */
  let pub = null;
  if (meas) pub = {hours: meas.hours.mid, n: meas.days, src: "measured"};
  else if (est) pub = {hours: est.h90.mid, n: Math.min(RECENT, span), src: "public"};

  if (num(st.h365)) {
    out.src.hours = "studio";
    if (num(st.h28)) { out.hours = {total: st.h365, recent: Math.min(st.h28, st.h365), n: 28, span}; out.src.hoursPace = "studio"; }
    else if (pub && est && Math.max(est.h365.mid, pub.hours) > 0) {
      /* no recent Studio figure: keep the Studio total and take only the shape (how much of the year fell in the recent stretch) from public data */
      out.hours = {total: st.h365, recent: st.h365 * Math.min(1, pub.hours / Math.max(est.h365.mid, pub.hours)), n: pub.n, span};
      out.src.hoursPace = pub.src;
    } else {                                               // nothing recent to go on: the pace is the average over the span
      out.hours = {total: st.h365, recent: st.h365 * Math.min(28, span) / span, n: 28, span}; out.src.hoursPace = "none"; out.average = true;
    }
  } else if (est) {
    out.src.hours = "public";
    const recent = num(st.h28) ? {hours: st.h28, n: 28, src: "studio"} : pub;
    out.hours = {total: Math.max(est.h365.mid, recent.hours), recent: recent.hours, n: recent.n, span};
    out.src.hoursPace = recent.src;
    out.range = {low: Math.min(est.h365.low, out.hours.total), high: Math.max(est.h365.high, out.hours.total)};
  } else { out.src.hours = "none"; out.src.hoursPace = "none"; }
  return out;
}

/* ---------- The answer for one set of entry numbers ---------- */
/* status: "met", "onpace" (days, and which side arrives last), "stalled" (why, per side) or "unknown" (what is missing).
   why.subs: "nopace" (no pace known), "flat" (not growing) or "slips"; why.hours: "short" (the pace levels off under the target) or "slips".
   "slips" means that side is there first but would be back under its number by the day the other side arrives:
   both have to be there on the same day. */
function outlook(track, b) {
  const subs = num(b.subs) ? subsOutlook(b.subs, b.subsPerDay, track.subs) : null;
  const hours = b.hours ? hoursOutlook(b.hours, track.hours) : null;
  const shortsMet = num(b.shorts90) && b.shorts90 >= track.shorts;
  const out = {track, subs, hours, shortsMet, status: "unknown", days: null, last: null, why: null, missing: null};
  if (!subs) { out.missing = "subs"; return out; }
  if (!hours && !shortsMet) { out.missing = "hours"; return out; }
  const sd = subs.met ? 0 : subs.days, hd = (shortsMet || hours.met) ? 0 : hours.days;
  if (sd === 0 && hd === 0) { out.status = "met"; out.days = 0; return out; }
  const stall = (last, why) => { out.status = "stalled"; out.last = last; out.why = why; return out; };
  if (sd == null || hd == null) {
    return stall(sd == null && hd == null ? "both" : sd == null ? "subs" : "hours",
      {subs: sd == null ? (subs.pace == null ? "nopace" : "flat") : null, hours: hd == null ? "short" : null});
  }
  /* The rolling total rises, then rises or falls, then stays level, so once it is back under the target it does not return. */
  if (!shortsMet && sd > hd && rollingAt(b.hours, sd) < track.hours - EPS) return stall("hours", {subs: null, hours: "slips"});
  if (hd > sd && subs.pace < 0 && subs.have + subs.pace * hd < track.subs) return stall("subs", {subs: "slips", hours: null});
  out.status = "onpace"; out.days = Math.max(sd, hd); out.last = sd > hd ? "subs" : "hours";
  return out;
}

/* Does an outlook land on or before the last day of the old rules? daysLeft counts the days from today to the change. */
const beforeChange = (o, daysLeft) => o.status === "met" || (o.status === "onpace" && Math.ceil(o.days - EPS) <= daysLeft - 1);

return {DAY, WINDOW, SHORTS_WINDOW, RECENT, MIN_SPAN, FAR, RULES, WATCH, FADE, LEVELS, clamp, shareInside, dayNumber, dayOf, dateOfDay, phase, parseNumber,
  watchSeconds, estimate, measured, pickBaseline, publicSubsPace, spanOf, tidy, rollingAt, hoursOutlook, hoursPaceBy,
  subsOutlook, subsPaceBy, basis, outlook, beforeChange};
});
