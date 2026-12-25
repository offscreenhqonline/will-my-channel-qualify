"use strict";
/* Will my channel qualify? Everything runs in this browser. The sums are in calc.js (window.WMCQ). */
const C = window.WMCQ;
const API = "https://www.googleapis.com/youtube/v3/";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ } }
};
const STORE_FAIL = "This browser would not save it (storage is blocked or full), so it will be gone when the page closes.";
const num = v => typeof v === "number" && Number.isFinite(v);
const nf0 = new Intl.NumberFormat(undefined, {maximumFractionDigits: 0}), nf1 = new Intl.NumberFormat(undefined, {maximumFractionDigits: 1});
const n0 = v => nf0.format(v);
const n1 = v => (Math.abs(v) >= 100 ? nf0 : nf1).format(v);
const big = v => v >= 1e6 ? nf1.format(v / 1e6) + "M" : nf0.format(Math.floor(v));
/* an estimated figure, to three significant figures, so it does not read as more exact than it is */
const sig3 = v => { v = Math.max(0, v); if (v < 1000) return Math.round(v); const p = Math.pow(10, Math.floor(Math.log10(v)) - 2); return Math.round(v / p) * p; };
const approx = v => sig3(v) >= 1e6 ? nf1.format(sig3(v) / 1e6) + "M" : nf0.format(sig3(v));
/* an estimate shown against its target: when rounding would land on the target or the other side of it, show the plain figure */
const approxVs = (v, target) => { const r = sig3(v); return (v < target) !== (r < target) || r === target ? nf0.format(Math.floor(v)) : approx(v); };
const pad = n => String(n).padStart(2, "0");
const fmtDay = n => C.dateOfDay(n).toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric"}).replace("Sept", "Sep");
const fmtTime = t => { const d = new Date(t); return isNaN(d) ? "" : `${fmtDay(C.dayOf(d))}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const plural = (n, word) => `${n0(n)} ${word}${n === 1 ? "" : "s"}`;
const T = C.RULES.tracks;
const CHANGE = "1 February 2027", LAST_OLD = "31 January 2027";

/* ---------- Saved state ---------- */
const store = {
  all() { const v = LS.get("wmcq.channels", {}); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; },
  save(all) { return LS.set("wmcq.channels", all); }
};
const demoRec = () => ({id: "demo", title: "Example channel", manual: true, last: null, snaps: [], studio: {subs: 612, s28: 56, h365: 2140, h28: 420}});
let current = LS.get("wmcq.current", null);   // id of the saved channel on screen
let demo = null;                              // the made-up example, while it is on screen (never stored)
let memory = null;                            // the record on screen, kept here when the browser refuses to store it
let busy = false, trackId = "next", lastModel = null;

/* Everything read back from storage passes through here, so a damaged or hand-edited entry cannot break the page. */
function cleanStudio(s) {
  const out = {};
  if (!s || typeof s !== "object") return out;
  for (const k of ["subs", "h365", "h28", "shorts90"]) if (num(s[k]) && s[k] >= 0) out[k] = s[k];
  if (num(s.s28)) out.s28 = s.s28;
  if (typeof s.first === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.first)) out.first = s.first;
  if (num(s.t)) out.t = s.t;
  return out;
}
function cleanTriple(v) { return v && num(v.low) && num(v.mid) && num(v.high) ? {low: v.low, mid: v.mid, high: v.high} : null; }
function cleanLast(l) {
  if (!l || typeof l !== "object" || !num(l.t)) return null;
  const e = l.est || {}, h365 = cleanTriple(e.h365), h90 = cleanTriple(e.h90);
  if (!h365 || !h90) return null;
  const m = l.meas && num(l.meas.days) && cleanTriple(l.meas.hours) ? {days: l.meas.days, hours: cleanTriple(l.meas.hours), views: +l.meas.views || 0, videos: +l.meas.videos || 0, subsPerDay: num(l.meas.subsPerDay) ? l.meas.subsPerDay : null} : null;
  return {t: l.t, subs: num(l.subs) ? l.subs : null, hidden: !!l.hidden, views: +l.views || 0, videos: +l.videos || 0,
    est: {h365, h90, views90: +e.views90 || 0, in365: +e.in365 || 0, in90: +e.in90 || 0, older: +e.older || 0, olderViews: +e.olderViews || 0, olderHours: +e.olderHours || 0, firstAge: num(e.firstAge) ? e.firstAge : null},
    span: num(l.span) ? C.clamp(l.span, C.MIN_SPAN, C.WINDOW) : C.WINDOW, complete: !!l.complete, exact: !!l.exact, long: +l.long || 0, listed: +l.listed || 0,
    uploads90: +l.uploads90 || 0, shortsN: +l.shortsN || 0, shortsViews: +l.shortsViews || 0, publicPace: num(l.publicPace) ? l.publicPace : null, meas: m, base: num(l.base) ? l.base : null};
}
function cleanRec(r) {
  if (!r || typeof r !== "object" || typeof r.id !== "string") return null;
  const manual = r.id === "manual";
  if (!manual && !/^UC[\w-]{22}$/.test(r.id)) return null;
  const snaps = [];
  for (const s of Array.isArray(r.snaps) ? r.snaps : []) {
    if (!s || !num(s.t) || !s.lf || typeof s.lf !== "object") continue;
    const lf = {};
    for (const [id, v] of Object.entries(s.lf)) if (/^[\w-]{11}$/.test(id) && num(v)) lf[id] = v;
    snaps.push({t: s.t, subs: num(s.subs) ? s.subs : null, lf});
  }
  return {id: r.id, manual, title: String(r.title || (manual ? "My channel" : "Channel")).slice(0, 100), handle: typeof r.handle === "string" ? r.handle.slice(0, 60) : "",
    thumb: typeof r.thumb === "string" && /^https:\/\/yt3\.(ggpht|googleusercontent)\.com\//.test(r.thumb) ? r.thumb : "", last: manual ? null : cleanLast(r.last), snaps, studio: cleanStudio(r.studio)};
}
function getRec() {
  if (demo) return demo;
  if (typeof current !== "string") return null;
  return cleanRec(store.all()[current]) || (memory && memory.id === current ? memory : null);
}
function putRec(rec) { const all = store.all(); all[rec.id] = rec; const ok = store.save(all); memory = ok ? null : rec; return ok; }

/* ---------- YouTube API ---------- */
let memKey = "";                              // the key, when this browser will not store it (kept until the page closes)
function getKey() { return LS.get("wmcq.key", "") || memKey; }
function showKeyBox() { $("keyBox").open = true; $("keyInput").focus(); }
async function yt(endpoint, params, key = getKey(), missingOk = false) {
  if (!key) { showKeyBox(); throw new Error("Add your YouTube API key first (the box below has opened), or type your numbers from YouTube Studio instead."); }
  const q = new URLSearchParams({...params, key});
  let res;
  try { res = await fetch(API + endpoint + "?" + q.toString()); }
  catch (e) { throw new Error("Could not reach YouTube's API. Check your connection."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data.error || {}, reason = err.errors && err.errors[0] && err.errors[0].reason, msg = String(err.message || "");
    if (missingOk && res.status === 404) return null;
    if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") throw new Error("Your key's daily allowance is used up. It resets at midnight Pacific time.");
    if (reason === "rateLimitExceeded" || reason === "userRateLimitExceeded") throw new Error("YouTube asked to slow down. Wait a minute and try again.");
    if (/referr?er/i.test(msg)) throw new Error("This key is limited to another website. Add this page's address to the key's website restrictions, or remove them.");
    if (reason === "accessNotConfigured" || /has not been used|is disabled|not enabled/i.test(msg)) throw new Error("The YouTube Data API v3 is not enabled for this key's project. Enable it in the Google Cloud console and try again.");
    if (reason === "keyInvalid" || res.status === 400 && /key/i.test(msg)) throw new Error("YouTube refused the API key. Check that you copied it fully and that the YouTube Data API v3 is enabled.");
    throw new Error("YouTube API error: " + (msg || res.status));
  }
  return data;
}

const RESERVED = new Set("watch feed about playlist results live shorts hashtag gaming premium account channel c user embed music kids trending signin logout upload studio t redirect".split(" "));
function parseInput(raw) {
  let s = String(raw || "").trim();
  try { s = decodeURIComponent(s); } catch (e) { /* keep as typed */ }
  let m;
  if ((m = s.match(/(?:^|\/)channel\/(UC[\w-]{22})/)) || (m = s.match(/^(UC[\w-]{22})$/))) return {id: m[1]};
  if ((m = s.match(/(?:^|\/)(@[^\/?#\s]+)/))) return {handle: m[1]};
  if ((m = s.match(/[?&]v=([\w-]{11})/)) || (m = s.match(/youtu\.be\/([\w-]{11})/)) || (m = s.match(/\/(?:shorts|live)\/([\w-]{11})/))) return {video: m[1]};
  if ((m = s.match(/\/user\/([^\/?#\s]+)/))) return {user: m[1]};
  if ((m = s.match(/\/c\/([^\/?#\s]+)/))) return {custom: m[1]};
  if ((m = s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/([^\/?#\s]+)\/?(?:[?#].*)?$/))) return RESERVED.has(m[1].toLowerCase()) ? null : {custom: m[1]};
  if (/youtube\.com|youtu\.be/i.test(s)) return null;
  if (/^[^\s\/?#]+$/.test(s)) return {handle: "@" + s};
  return null;
}

async function resolveChannel(raw) {
  const p = parseInput(raw);
  if (!p) throw new Error("That does not look like a channel. Try @handle, a youtube.com/@handle or youtube.com/channel/UC… link, or a video link.");
  const part = "snippet,contentDetails,statistics";
  const first = r => r.items && r.items[0];
  if (p.video) {
    const v = first(await yt("videos", {part: "snippet", id: p.video}));
    if (!v) throw new Error("Video not found.");
    return first(await yt("channels", {part, id: v.snippet.channelId}));
  }
  if (p.id) return first(await yt("channels", {part, id: p.id}));
  if (p.handle) return first(await yt("channels", {part, forHandle: p.handle}));
  if (p.user) {
    const c = first(await yt("channels", {part, forUsername: p.user}));
    if (c) return c;
    return first(await yt("channels", {part, forHandle: "@" + p.user}));
  }
  const byHandle = first(await yt("channels", {part, forHandle: "@" + p.custom}));
  if (byHandle) return byHandle;
  const s = first(await yt("search", {part: "snippet", type: "channel", maxResults: 1, q: p.custom}));   // 100 units; last resort for old /c/ links
  if (!s) return null;
  const c = first(await yt("channels", {part, id: s.snippet.channelId}));
  if (c && !confirm(`The closest match for "${p.custom}" is the channel "${c.snippet.title}". Check it?`)) throw new Error("Not checked.");
  return c;
}

function isoSeconds(d) {
  const m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/.exec(d || "");
  return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
}

/* One of a channel's upload lists, newest first: [{id, t}]. missing means the list does not exist (the channel has none of that kind).
   since stops the reading once a whole page is older than that moment. */
async function readList(playlistId, cap, since) {
  const out = {items: [], complete: true, missing: false};
  let pageToken = "";
  for (;;) {
    const r = await yt("playlistItems", {part: "contentDetails", playlistId, maxResults: 50, ...(pageToken ? {pageToken} : {})}, undefined, true);
    if (!r) { out.missing = true; return out; }
    let newest = -Infinity;
    for (const i of r.items || []) {
      const cd = i.contentDetails || {}, t = Date.parse(cd.videoPublishedAt);
      if (!cd.videoId || !Number.isFinite(t)) continue;                 // a removed or private entry has no publish time
      newest = Math.max(newest, t);
      if (since && t < since) continue;
      if (out.items.length < cap) out.items.push({id: cd.videoId, t});
    }
    if (!r.nextPageToken) return out;
    if (since && newest < since) return out;
    if (out.items.length >= cap) { out.complete = false; return out; }
    pageToken = r.nextPageToken;
  }
}

/* Length and views for a list of videos, keeping each one's publish time from the list. */
async function readVideos(items, say) {
  const when = new Map(items.map(x => [x.id, x.t])), out = [];
  for (let i = 0; i < items.length; i += 50) {
    const r = await yt("videos", {part: "contentDetails,statistics", id: items.slice(i, i + 50).map(x => x.id).join(","), maxResults: 50, fields: "items(id,contentDetails/duration,statistics/viewCount)"});
    for (const v of r.items || []) out.push({id: v.id, t: when.get(v.id), s: isoSeconds(v.contentDetails && v.contentDetails.duration), v: +(v.statistics && v.statistics.viewCount) || 0});
    say(`reading videos… ${out.length} of ${items.length}`);
  }
  return out;
}

async function checkChannel(input, say) {
  say("finding the channel…");
  const ch = await resolveChannel(input);
  if (!ch) throw new Error("Channel not found. Check the handle or link.");
  const now = Date.now(), tail = ch.id.slice(2), st = ch.statistics || {}, sn = ch.snippet || {};
  const since90 = now - C.SHORTS_WINDOW * C.DAY, count = +st.videoCount || 0;
  say("listing uploads…");
  /* YouTube keeps one list per kind of upload (videos, live streams, Shorts). One call says which of them this channel has, and how long each is. */
  const ids = {lf: "UULF" + tail, live: "UULV" + tail, sh: "UUSH" + tail};
  const pl = await yt("playlists", {part: "contentDetails", id: Object.values(ids).join(","), maxResults: 50, fields: "items(id,contentDetails/itemCount)"});
  const size = new Map((pl.items || []).map(i => [i.id, +(i.contentDetails && i.contentDetails.itemCount) || 0]));
  const none = {items: [], complete: true, missing: true};
  const list = (id, cap, since) => size.has(id) ? readList(id, cap, since) : none;
  let long, shorts, exact = true, complete, listed = 0;
  if (!size.size && count > 0) {
    /* none of the separate lists came back: read the plain uploads list and treat anything up to three minutes as a Short */
    exact = false;
    const all = await readList("UU" + tail, 500), vids = await readVideos(all.items, say);
    complete = all.complete;
    long = vids.filter(x => x.s > 180);
    shorts = vids.filter(x => x.s > 0 && x.s <= 180 && x.t >= since90);
  } else {
    const lf = await list(ids.lf, 500), live = await list(ids.live, 200), sh = await list(ids.sh, 500, since90);
    complete = lf.complete && live.complete;
    listed = (size.get(ids.lf) || 0) + (size.get(ids.live) || 0);
    long = (await readVideos([...lf.items, ...live.items], say)).filter(x => x.s > 0);   // a stream that is live or still to come has no length yet
    shorts = sh.items.length ? await readVideos(sh.items, say) : [];
  }
  const est = C.estimate(long, now), span = C.spanOf(est, complete);
  const uploads90 = long.filter(x => x.t >= since90).length + shorts.length;
  const shortsViews = shorts.reduce((a, x) => a + x.v, 0);
  const subs = st.hiddenSubscriberCount || st.subscriberCount == null ? null : +st.subscriberCount;
  const created = Date.parse(sn.publishedAt), ageDays = Number.isFinite(created) ? (now - created) / C.DAY : C.RECENT;
  const publicPace = C.publicSubsPace(subs, +st.viewCount || 0, est.views90 + shortsViews, C.clamp(ageDays, C.MIN_SPAN, C.RECENT));

  const old = cleanRec(store.all()[ch.id]) || (memory && memory.id === ch.id ? memory : null);
  const snaps = old ? old.snaps.filter(s => now - s.t <= 60 * C.DAY && s.t <= now) : [];
  const base = C.pickBaseline(snaps, now), meas = base ? C.measured(base, long, now, subs) : null;
  const bucket = t => Math.floor(C.dayOf(new Date(t)) / 5);                 // at most one saved check every five days
  if (!snaps.some(s => bucket(s.t) === bucket(now))) {
    const map = {};
    for (const x of long.slice().sort((a, b) => b.t - a.t).slice(0, 500)) map[x.id] = x.v;
    snaps.push({t: now, subs, lf: map});
  }
  const thumbs = sn.thumbnails || {}, thumb = (thumbs.medium || thumbs.default || {}).url || "";
  const rec = {id: ch.id, title: sn.title || "Channel", handle: sn.customUrl || "", thumb, snaps, studio: old ? old.studio : {},
    last: {t: now, subs, hidden: subs == null, views: +st.viewCount || 0, videos: count, est, span, complete, exact, long: long.length, listed,
      uploads90, shortsN: shorts.length, shortsViews, publicPace,
      meas: meas ? {days: meas.days, hours: meas.hours, views: meas.views, videos: meas.videos, subsPerDay: meas.subsPerDay} : null, base: base ? base.t : null}};
  return {rec: cleanRec(rec), saved: putRec(rec)};
}

/* ---------- The answer ---------- */
const today = () => C.dayOf(new Date());
function goalDay(t0, months) { const d = C.dateOfDay(t0), y = d.getFullYear(), mo = d.getMonth() + months; return C.dayOf(new Date(y, mo, Math.min(d.getDate(), new Date(y, mo + 1, 0).getDate()))); }
/* The day the numbers were read. Every date is worked out from it, so an old check does not drift later each day it sits. */
function dataDay(rec) {
  const now = today(), days = [];
  if (rec.last) days.push(C.dayOf(new Date(rec.last.t)));
  if (rec.studio && num(rec.studio.t) && Object.keys(rec.studio).length > 1) days.push(C.dayOf(new Date(rec.studio.t)));
  return days.length ? Math.min(now, Math.max(...days)) : now;
}
function spanOfRec(rec, t0) {
  if (rec.last) return rec.last.span;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rec.studio.first || "");
  if (!m) return C.WINDOW;
  const age = t0 - C.dayNumber(+m[1], +m[2], +m[3]);
  return age >= 1 && age < C.WINDOW ? Math.max(age, C.MIN_SPAN) : C.WINDOW;
}
const dateIn = (days, t0) => { const d = Math.ceil(days - 1e-9); return d > C.FAR ? null : fmtDay(t0 + d); };
const orFar = s => s || "more than five years away";

function buildModel(rec) {
  const L = rec.last, st = rec.studio || {}, now = today(), t0 = dataDay(rec), ph = C.phase(now), ph0 = C.phase(t0);
  const b = C.basis({subs: L ? L.subs : null, publicPace: L ? L.publicPace : null, est: L ? L.est : null, meas: L ? L.meas : null, span: spanOfRec(rec, t0), studio: st});
  const ids = ph.before ? ["next", "now", "fan"] : ["next", "fan"];
  if (!ids.includes(trackId)) trackId = "next";
  const id = trackId, track = T[id], o = C.outlook(track, b);
  const months = [3, 6, 12].includes(+LS.get("wmcq.goal", 6)) ? +LS.get("wmcq.goal", 6) : 6;
  const goal = id === "now" ? ph.lastOldDay : goalDay(now, months), t = goal - t0;
  const watchDone = o.shortsMet || (o.hours && o.hours.met);
  /* a side that is there now but, at this pace, under its number again by the goal date still needs a pace */
  const hoursSlip = !!(o.hours && o.hours.met && !o.shortsMet && t > 0 && C.rollingAt(b.hours, t) < track.hours - 1e-6);
  const subsFall = !!(o.subs && o.subs.met && o.subs.pace < 0 && t > 0 && o.subs.have + o.subs.pace * t < track.subs);
  const need = {goal, t, subs: o.subs && !o.subs.met ? C.subsPaceBy(b.subs, track.subs, t) : null, hours: b.hours && (!watchDone || hoursSlip) ? C.hoursPaceBy(b.hours, track.hours, t) : null, hoursSlip, subsFall};
  const m = {rec, L, st, now, t0, ph, b, ids, id, track, o, months, need, watchDone, est: b.src.hours === "public"};
  m.inTime = id !== "now" || C.beforeChange(o, ph0.daysLeft);
  m.band = bandOf(m);
  m.unsure = m.band === "maybe" && !!(o.hours && o.hours.met);   // the estimate's middle clears the target but its cautious end does not
  m.rough = (m.est && !o.shortsMet) || (b.src.subsPace === "public" && !(o.subs && o.subs.met));
  m.verdict = verdict(m);
  const note = nowNote(m);
  if (note) m.verdict.body.unshift(note);
  if (now - t0 >= 2) m.verdict.body.push(`These numbers are from ${fmtDay(t0)}, ${plural(now - t0, "day")} ago, and every date here is worked out from that day. ${rec.manual ? "Update them" : "Check again"} for a current answer.`);
  return m;
}

/* Before the change, on the new numbers: say so when the numbers that still apply are met, or will be in time. */
function nowNote(m) {
  if (m.id !== "next" || !m.ph.before || m.verdict.kind === "met" || m.verdict.kind === "unknown") return null;
  const o = C.outlook(T.now, m.b), what = `the numbers that apply until ${LAST_OLD} (1,000 subscribers and 4,000 watch hours)`;
  if (o.status === "met") {
    const sure = !m.est || o.shortsMet || !m.b.range || m.b.range.low >= T.now.hours;
    return `${sure ? "This channel already meets" : "By this page's estimate this channel may already meet"} ${what}. See "Numbers until 31 Jan" above.`;
  }
  if (C.beforeChange(o, C.phase(m.t0).daysLeft)) return `At this pace it reaches ${what} around ${m.rough ? "about " : ""}${dateIn(o.days, m.t0)}, before the change. See "Numbers until 31 Jan" above.`;
  return null;
}

const SIDE = {
  subs(m) {
    const s = m.o.subs;
    if (!s) return "Not known";
    if (s.met) return s.pace < 0 ? "There now, but falling" : "Done";
    if (s.pace == null) return "No pace to go on yet";
    if (s.days == null) return "Not growing at the moment";
    return "At this pace: " + orFar(dateIn(s.days, m.t0));
  },
  hours(m) {
    const h = m.o.hours;
    if (m.o.shortsMet && !(h && h.met)) return "Covered by the Shorts route";
    if (!h) return "Not known";
    if (m.unsure) return `May be there: estimate runs ${approxVs(m.b.range.low, m.track.hours)} to ${approxVs(m.b.range.high, m.track.hours)}`;
    if (h.met) return m.est ? "Looks past it" : h.slip != null && dateIn(h.slip, m.t0) ? `There now; under it around ${dateIn(h.slip, m.t0)}` : "Done";
    if (m.b.average) return "Pace not known: add the last 28 days";
    if (h.days == null) return `At this pace it levels off near ${m.est ? approxVs(h.settle, m.track.hours) : n0(Math.floor(h.settle))}`;
    return "At this pace: " + orFar(dateIn(h.days, m.t0));
  }
};

/* Where the target sits against a public estimate's range: "over" (even the cautious end clears it), "under" (even the generous
   end does not) or "maybe". null when the hours are the visitor's own figure or the Shorts route already covers them. */
function bandOf(m) {
  const {b, track, o} = m;
  if (!m.est || !b.range || o.shortsMet) return null;
  return b.range.low >= track.hours ? "over" : b.range.high < track.hours ? "under" : "maybe";
}

function verdict(m) {
  const {o, b, ph, t0, id, track, rec, L, band} = m, S = n0(track.subs), H = n0(track.hours);
  const name = id === "fan" ? "fan funding numbers" : id === "now" ? "current entry numbers" : ph.before ? "new entry numbers" : "entry numbers";
  const late = id === "now" ? {tone: "bad", title: "Not before 1 February at this pace", pic: ["NOT BEFORE", "1 FEBRUARY"]} : null;
  const range = b.range ? `${approxVs(b.range.low, track.hours)} to ${approxVs(b.range.high, track.hours)}` : "";
  const about = m.rough ? "about " : "", viaShorts = o.shortsMet && !(o.hours && o.hours.met);
  const UPL = `This tier also asks for ${track.uploads} public uploads in the last ${track.uploadDays} days`;
  const guessed = m.est ? ", by this page's estimate" : "";
  /* an estimate whose generous end already clears the target: point at the real figure */
  const hedge = body => { if (band === "maybe" && o.hours && !o.hours.met) body.push(`The generous end of this page's watch-hour estimate (${approxVs(b.range.high, track.hours)}) reaches past ${H}, so the Earn tab in YouTube Studio is worth a look.`); return body; };

  if (o.status === "unknown") {
    const body = o.missing === "subs"
      ? (rec.last && rec.last.hidden ? "This channel hides its subscriber count. Type it in the box below to get an answer." : "Type the channel's subscribers in the box below to get an answer.")
      : "Type the public watch hours for the last 365 days in the box below (YouTube Studio, under Earn) to get an answer.";
    return {kind: "unknown", tone: "none", title: "A number is missing", body: [body], pic: ["NUMBERS", "NEEDED"]};
  }

  if (o.status === "met") {
    const body = [];
    if (band === "maybe") {
      body.push(`Subscribers are there. The watch hours are this page's estimate from public views, and it runs from ${range}: ${H} sits inside that range.`);
      body.push("The Earn tab in YouTube Studio has the figure YouTube counts. Type it in below for a firm answer.");
      return {kind: "close", tone: "warn", title: "Too close to call from public data", body, pic: ["TOO CLOSE", "TO CALL"]};
    }
    if (viaShorts) body.push(`${S} subscribers are there, and the Shorts views clear the Shorts route.`);
    else if (band === "over") body.push(`${S} subscribers are there, and even the cautious end of this page's watch-hour estimate (${approxVs(b.range.low, track.hours)}) is past ${H}. The Earn tab in YouTube Studio has the figure YouTube counts.`);
    else body.push(`${S} subscribers and ${H} watch hours are both there.`);
    if (!band && !viaShorts && o.hours.slip != null) body.push(`At the current pace the 12-month total would dip under ${H} around ${orFar(dateIn(o.hours.slip, t0))}.`);
    if (id === "fan" && L && L.uploads90 < track.uploads) {
      body.push(`${UPL}, and this channel has ${n0(L.uploads90)}.`);
      return {kind: "uploads", tone: "warn", title: "The numbers are there, the uploads are not", body, pic: ["UPLOADS", "NEEDED"]};
    }
    if (id === "fan" && !L) {
      body.push(`${UPL}, which this page cannot see from typed numbers.`);
      return {kind: "uploads", tone: "warn", title: "The numbers are there; check the uploads", body, pic: ["CHECK THE", "UPLOADS"]};
    }
    body.push("A channel that is not in the Partner Program yet can apply in YouTube Studio, under Earn. YouTube reviews every channel before it can earn.");
    return {kind: "met", tone: "good", title: (band ? "Looks past the " : "Meets the ") + name, body, pic: band ? ["LOOKS", "THERE"] : ["ALREADY", "THERE"]};
  }

  if (o.status === "onpace") {
    const date = dateIn(o.days, t0), sDate = o.subs.met ? null : orFar(dateIn(o.subs.days, t0));
    const hDate = m.watchDone ? null : orFar(dateIn(o.hours.days, t0));
    const hoursThere = o.shortsMet && !(o.hours && o.hours.met) ? "The Shorts route already covers the watch side."
      : band === "maybe" ? `Watch hours may be there already: this page's estimate runs from ${range}.`
      : band === "over" ? "Watch hours look there already, by this page's estimate."
      : "Watch hours are already there.";
    const body = hedge([o.last === "hours"
      ? `Watch hours arrive last${guessed}. ${o.subs.met ? "Subscribers are already there." : `Subscribers reach ${S} around ${sDate}.`}`
      : `Subscribers arrive last. ${m.watchDone ? hoursThere : `Watch hours reach ${H} around ${hDate}${guessed}.`}`]);
    if (viaShorts) body.push(`That assumes the Shorts views stay at ${big(track.shorts)} or more in the rolling 90 days until then. This page does not project Shorts views.`);
    if (id === "fan" && !(L && L.uploads90 >= track.uploads)) body.push(L ? `${UPL}, and this channel has ${n0(L.uploads90)}.` : `${UPL}, which this page cannot see from typed numbers.`);
    if (late && !m.inTime) {
      body.unshift(`The old numbers would be reached around ${orFar(date)}, after the new ones replace them on ${CHANGE}.`);
      return {kind: "pace", ...late, body};
    }
    if (late) {
      const spare = ph.lastOldDay - (t0 + Math.ceil(o.days - 1e-9)), tight = spare < 3;
      body.push(tight ? `That leaves ${plural(spare, "day")} before the numbers change, and the Earn tab can take 48 to 72 hours to catch up, so this is very tight.`
        : `That leaves ${plural(spare, "day")} before the numbers change. The Earn tab can take 48 to 72 hours to catch up, so leave room.`);
      if (m.rough) body.push("The date rests on this page's estimate from public data. Your Studio numbers give a firmer one.");
      return {kind: "pace", tone: tight || viaShorts ? "warn" : "good", title: `On pace for ${about}${date}, ${tight ? "just " : ""}before the change`, body, pic: [m.rough ? "ON PACE FOR ABOUT" : "ON PACE FOR", date.toUpperCase()]};
    }
    body.push("That is the first day both numbers are there if the current pace carries on.");
    if (m.rough && date) body.push("The date rests on this page's estimate from public data. Your Studio numbers give a firmer one.");
    if (!date) return {kind: "pace", tone: "warn", title: "On pace, but more than five years away", body, pic: ["5+ YEARS", "AT THIS PACE"]};
    if (viaShorts) return {kind: "pace", tone: "warn", title: `On pace for ${about}${date} if the Shorts views hold`, body, pic: ["ON PACE IF", "SHORTS HOLD"]};
    return {kind: "pace", tone: "good", title: `On pace for ${about}${date}`, body, pic: [m.rough ? "ON PACE FOR ABOUT" : "ON PACE FOR", date.toUpperCase()]};
  }

  const body = [];
  if (o.why.hours === "short") {
    const h = o.hours;
    if (b.average) body.push(`There is no recent figure to go on, so this assumes the year's average pace, which only holds the total at ${n0(Math.floor(h.have))}. Add the last 28 days in the box below to see which way it is heading.`);
    else body.push(`${m.est ? "By this page's estimate, at" : "At"} the current pace the 12-month watch hours level off near ${m.est ? approxVs(h.settle, track.hours) : n0(Math.floor(h.settle))}, short of ${H}. Hours older than a year drop out as new ones come in, so it takes about ${n1(h.hold)} hours a day to get there; the pace now is ${m.est ? "about " : ""}${n1(h.pace)}.`);
  }
  if (o.why.hours === "slips") body.push(`Subscribers reach ${S} around ${orFar(dateIn(o.subs.days, t0))}, but at the current pace the 12-month watch hours would be back under ${H} by then. Both numbers have to be there on the same day.`);
  if (o.why.subs === "slips") body.push(`Subscribers are past ${S} today but falling, and at this pace would be under it before the watch hours arrive. Both numbers have to be there on the same day.`);
  if (o.why.subs === "nopace") body.push(rec.last
    ? "There is no subscriber pace to go on yet. Add the subscribers gained in the last 28 days in the box below, or check again in a few days."
    : "There is no subscriber pace to go on yet. Add the subscribers gained in the last 28 days in the box below.");
  if (o.why.subs === "flat") body.push("Subscribers are not growing at the moment.");
  hedge(body);
  /* a pace that is simply not known yet is not a "no" */
  const hoursUnknown = o.why.hours === "short" && b.average, subsUnknown = o.why.subs === "nopace";
  if ((hoursUnknown || subsUnknown) && (!o.why.hours || hoursUnknown) && (!o.why.subs || subsUnknown)) {
    const title = hoursUnknown && subsUnknown ? "Pace not known yet" : hoursUnknown ? "Watch-hour pace not known yet" : "Subscriber pace not known yet";
    return {kind: "pace", tone: "none", title, body, pic: ["PACE", "NOT KNOWN"]};
  }
  return late ? {kind: "pace", ...late, body} : {kind: "pace", tone: "bad", title: "Not on pace yet", body, pic: ["NOT ON PACE", "YET"]};
}

/* ---------- Page ---------- */
const SRC = {studio: "your Studio number", public: "public data", measured: "measured between your checks", none: "not known"};
const TRACK_NAME = {
  next: ph => ph.before ? ["New numbers", "ads, from 1 Feb 2027"] : ["Ads and Premium", "1,000 subscribers, 8,000 hours"],
  now: () => ["Numbers until 31 Jan", "ads, 4,000 hours"],
  fan: () => ["Fan funding tier", "500 subscribers, 3,000 hours"]
};
const TRACK_NOTE = {
  next: m => m.ph.before
    ? `From ${CHANGE}, new creators need 1,000 subscribers and 8,000 public watch hours in the last 365 days (or 20M Shorts views in 90 days) for ad and Premium revenue. YouTube says channels already in the program are not impacted by this update.`
    : "New creators need 1,000 subscribers and 8,000 public watch hours in the last 365 days (or 20M Shorts views in 90 days) for ad and Premium revenue.",
  now: m => `Until ${LAST_OLD} the entry numbers are 1,000 subscribers and 4,000 public watch hours in the last 12 months (or 10M Shorts views in 90 days). ${m.ph.daysLeft === 1 ? "Today is the last day." : plural(m.ph.daysLeft - 1, "day") + " left after today."}`,
  fan: () => "Unchanged: 500 subscribers, 3 public uploads in the last 90 days, and 3,000 public watch hours in the last 12 months (or 3M Shorts views in 90 days). It opens memberships, Supers and Shopping in eligible countries, not ad revenue."
};
const PIC_TRACK = {next: ph => ph.before ? "YouTube ads · entry numbers from 1 Feb 2027" : "YouTube ads · entry numbers", now: () => "YouTube ads · entry numbers until 31 Jan 2027", fan: () => "YouTube fan funding tier"};

function setStatus(msg, bad) { const s = $("status"); s.textContent = msg || ""; s.classList.toggle("bad", !!bad); }
function setBusy(v) { busy = v; for (const id of ["checkBtn", "recheckBtn", "removeBtn", "manualBtn", "demoBtn"]) $(id).disabled = v; $("progress").hidden = !v; }

/* value is the number (null when it is not known), text is how it reads. band is an estimate's range; with open set, the range is
   drawn on its own and no percentage is claimed. */
function meterHTML(label, tag, value, text, target, met, line, band, open, rough) {
  const known = num(value) && !open, pct = met ? 100 : known ? C.clamp(Math.floor(value / target * 100), 0, 99) : 0;
  const from = band ? C.clamp(band.low / target * 100, 0, 100) : 0, to = band ? C.clamp(band.high / target * 100, 0, 100) : 0;
  const bandHTML = band && to > from ? `<span class="band" data-l="${from}" data-w="${to - from}"></span>` : "";
  const say = open ? `${label}: an estimate from ${approx(band.low)} to ${approx(band.high)} against a target of ${n0(target)}` : known ? `${label}: ${rough ? "about " : ""}${pct}% of the target` : `${label}: not known`;
  return `<div class="meter"><div class="nm"><span>${esc(label)}</span>${tag ? `<span class="tag">${esc(tag)}</span>` : ""}</div>
    <div class="big">${esc(text)} <small>of ${esc(n0(target))}</small></div>
    <div class="bar${met ? " done" : ""}" role="img" aria-label="${esc(say)}">${bandHTML}<span class="fill" data-w="${pct}"></span></div>
    <div class="ln">${known && !rough ? pct + "% · " : ""}<b>${esc(line)}</b></div></div>`;
}
function paceCell(perDay, done, whole) {
  if (done) return "<td><b>Done</b></td>";
  if (perDay == null) return "<td><b>–</b><small>not known yet</small></td>";
  return `<td><b>${esc(whole ? n0(Math.ceil(perDay * 28 - 1e-9)) : n1(perDay * 28))}</b><small>${esc(n1(perDay))} a day</small></td>`;
}

function render() {
  const rec = getRec(), has = !!rec;
  $("result").hidden = !has;
  const key = getKey();
  $("keyBadge").textContent = key ? "saved" : "not set";
  $("keyBadge").classList.toggle("ok", !!key);
  if (!$("keyState").dataset.msg) $("keyState").textContent = key ? `A key ending in …${String(key).slice(-4)} is ${memKey && !LS.get("wmcq.key", "") ? "kept until this page closes" : "saved in this browser"}.` : "No key saved yet.";
  const ph0 = C.phase(today());
  $("promise").textContent = `YouTube's Partner Program entry numbers ${ph0.before ? "change" : "changed"} on ${CHANGE}. See where a channel stands, the pace it needs, and the date it gets there.`;
  const all = store.all(), ids = Object.keys(all).filter(id => cleanRec(all[id]));
  $("chanPick").hidden = !!demo || ids.length < 2;
  $("chanSel").innerHTML = ids.map(id => `<option value="${esc(id)}">${esc(id === "manual" ? "My numbers" : cleanRec(all[id]).title)}</option>`).join("");
  if (!demo && current) $("chanSel").value = current;
  if (!has) { lastModel = null; return; }

  const m = lastModel = buildModel(rec), {L, o, b, track, id, ph, t0} = m;
  $("demoNote").hidden = !demo;
  $("recheckBtn").hidden = rec.manual;
  $("removeBtn").textContent = demo ? "Close example" : "Remove";
  const avatar = rec.thumb ? `<img src="${esc(rec.thumb)}" alt="" width="56" height="56" referrerpolicy="no-referrer">` : `<span class="ava" aria-hidden="true">${esc((rec.title.trim()[0] || "?").toUpperCase())}</span>`;
  const meta = L ? `${L.hidden ? "subscriber count hidden" : plural(L.subs, "subscriber")} · ${plural(L.videos, "public video")} · checked ${fmtTime(L.t)}` : demo ? "made-up numbers" : "your own numbers";
  $("chead").innerHTML = `${avatar}<div><b>${esc(rec.title)}</b><span class="sub">${esc(meta)}</span></div>`;

  $("tracks").innerHTML = m.ids.map(x => { const [a, s] = TRACK_NAME[x](ph); return `<button type="button" role="radio" data-track="${x}" aria-checked="${x === id}" tabindex="${x === id ? 0 : -1}">${esc(a)}<small>${esc(s)}</small></button>`; }).join("");
  $("trackNote").textContent = TRACK_NOTE[id](m);

  const v = m.verdict;
  $("verdict").className = "verdict " + v.tone;
  $("verdict").innerHTML = `<b>${esc(v.title)}</b>` + v.body.map(p => `<p>${esc(p)}</p>`).join("");

  const subsHave = o.subs ? n0(o.subs.have) : "?", hrs = o.hours;
  const hoursHave = hrs ? (m.est ? "about " + approxVs(hrs.have, track.hours) : n0(Math.floor(hrs.have))) : "?";
  const mine = demo ? "example" : "your number";
  $("meters").innerHTML =
    meterHTML("Subscribers", o.subs ? (b.src.subs === "studio" ? mine : "public count") : "", o.subs ? o.subs.have : null, subsHave, track.subs, !!(o.subs && o.subs.met),
      o.subs ? SIDE.subs(m) : "Add the subscriber count below") +
    meterHTML("Watch hours, last 365 days", hrs ? (m.est ? "estimate" : mine) : "", hrs ? hrs.have : null, hoursHave, track.hours, !!(hrs && hrs.met) && !m.unsure,
      hrs || o.shortsMet ? SIDE.hours(m) : "Add your watch hours below", m.est && hrs && (!hrs.met || m.unsure) ? b.range : null, m.unsure, m.est);
  for (const e of $("meters").querySelectorAll("[data-w]")) { e.style.width = e.dataset.w + "%"; if (e.dataset.l) e.style.left = e.dataset.l + "%"; }

  const goalText = fmtDay(m.need.goal), noTime = m.need.t <= 0, subsDone = !!(o.subs && o.subs.met);
  $("goalRow").hidden = id === "now";
  $("goalSel").value = String(m.months);
  $("goalDate").textContent = "that is by " + goalText;
  $("paceTitle").textContent = id === "now" ? `The pace it takes to be there by ${LAST_OLD}` : "The pace it takes";
  const none = why => `<td><b>–</b><small>${why}</small></td>`, done = "<td><b>Done</b></td>";
  const subsNeed = subsDone && !m.need.subsFall ? done : subsDone ? `<td><b>Stop the fall</b><small>under ${esc(n0(track.subs))} by then at this pace</small></td>` : noTime ? none("no days left") : paceCell(m.need.subs, false, true);
  const hoursNeed = m.unsure ? none("the estimate is too wide to say") : m.watchDone && !m.need.hoursSlip ? done : noTime ? none("no days left") : paceCell(m.need.hours, false);
  $("pace").innerHTML = `<tr><th scope="col"></th><th scope="col">Now, every 28 days</th><th scope="col">Needed, every 28 days</th></tr>
    <tr><th scope="row">Subscribers${b.src.subsPace === "public" ? " <small>rough guess</small>" : ""}</th>${paceCell(o.subs ? o.subs.pace : null, false)}${subsNeed}</tr>
    <tr><th scope="row">Watch hours${!hrs ? "" : b.average ? " <small>year's average</small>" : b.src.hoursPace === "measured" ? " <small>measured</small>" : b.src.hoursPace === "public" ? " <small>estimate</small>" : ""}</th>${paceCell(hrs ? hrs.pace : null, false)}${hoursNeed}</tr>`;
  $("holdLine").textContent = `Staying at ${n0(track.hours)} takes about ${n1(track.hours / C.WINDOW)} watch hours a day (${n0(track.hours / C.WINDOW * 28)} every 28 days), because hours older than a year drop out.`;

  const pts = [];
  if (m.est && L) {
    const e = L.est;
    pts.push(`<b>Watch hours are an estimate</b> from public views and video lengths: somewhere between ${esc(approx(b.range.low))} and ${esc(approx(b.range.high))}. ${e.in365 ? `${esc(plural(e.in365, "video"))} from the last 365 days ${e.in365 === 1 ? "is" : "are"} counted in full.` : e.older ? "No long-form video was published in the last 365 days." : "There are no public long-form videos to count."}`
      + (e.older ? ` ${esc(plural(e.older, "older video"))} (${esc(big(e.olderViews))} lifetime views) ${e.older === 1 ? "is" : "are"} counted for a share of ${e.older === 1 ? "its" : "their"} views that shrinks with age, because the views older videos got this year cannot be seen publicly. That share is the widest part of the range.` : "")
      + " Add your Studio numbers below for an exact standing.");
  }
  if (L && b.src.hoursPace === "measured") pts.push(`<b>The pace is measured:</b> ${esc(n0(L.meas.views))} views gained on ${esc(plural(L.meas.videos, "video"))} since your check on ${esc(fmtDay(C.dayOf(new Date(L.base))))} (${esc(n1(L.meas.days))} days ago).`);
  else if (L && b.src.hoursPace === "public") pts.push("<b>The pace is a first guess:</b> the last 90 days as this page estimates them. Check again in a few days and it is measured from the views actually gained in between.");
  if (b.src.subsPace === "public") pts.push("<b>The subscriber pace is rough:</b> lifetime subscribers per view, times this page's estimate of views a day over the last 90 days. The subscribers gained in the last 28 days, from Analytics, is the real number.");
  let shorts = `<b>Shorts route:</b> ${esc(big(track.shorts))} engaged Shorts views in the last 90 days works in place of the watch hours.`;
  if (num(b.shorts90)) shorts += ` You entered ${esc(big(b.shorts90))}: ${o.shortsMet ? "that clears it" : Math.floor(b.shorts90 / track.shorts * 100) + "% of the way"}.`;
  else if (L && L.shortsN) shorts += ` The ${esc(plural(L.shortsN, "Short"))} posted in the last 90 days ${L.shortsN === 1 ? "has" : "have"} ${esc(big(L.shortsViews))} public views. YouTube counts engaged views, which are lower, and also counts older Shorts: the Earn tab has the real number.`;
  pts.push(shorts);
  if (id === "fan") pts.push(L ? `<b>Public uploads in the last 90 days:</b> ${esc(n0(L.uploads90))}${L.uploads90 >= track.uploads ? ", which covers the 3 this tier asks for." : " of the 3 this tier asks for."}` : "<b>This tier also asks for 3 public uploads in the last 90 days.</b> This page cannot see those without a channel check.");
  if (id !== "fan") pts.push(ph.before
    ? `<b>Already in the Partner Program?</b> YouTube's page says: "If you are already in YPP, your status is not impacted by this update." It does not say which ad numbers apply to a channel that joined through the fan funding tier. The updated terms do need accepting in YouTube Studio by ${LAST_OLD} to keep earning.`
    : `<b>Already in the Partner Program?</b> YouTube's page says: "If you are already in YPP, your status is not impacted by this update." It does not say which ad numbers apply to a channel that joined through the fan funding tier.`);
  if (id === "now") pts.push(`<b>Close to the line?</b> YouTube's pages do not say how an application sent before ${CHANGE} and still in review on that date is treated.`);
  if (L && L.subs != null && L.subs >= 1000 && b.src.subs === "public") pts.push("YouTube rounds public subscriber counts down once a channel passes 1,000.");
  if (L && !L.complete) pts.push(L.listed > L.long
    ? `Only the newest ${esc(n0(L.long))} of this channel's ${esc(n0(L.listed))} videos and live streams were read (up to 500 videos and 200 streams), so the oldest are not in the estimate.`
    : "Only the newest 500 videos were read, so the oldest are not in the estimate.");
  if (L && !L.exact) pts.push("This channel's Shorts could not be told apart exactly, so uploads up to three minutes long were treated as Shorts.");
  $("points").innerHTML = pts.map(p => `<li>${p}</li>`).join("");
  $("basisLine").textContent = demo ? "Standing on: the example's made-up numbers." : `Standing on: subscribers ${b.src.subs === "none" ? "not known" : "from " + SRC[b.src.subs]}; subscriber pace ${b.src.subsPace === "public" ? "a rough guess from public data" : SRC[b.src.subsPace]}; watch hours ${b.src.hours === "public" ? "estimated from public data" : SRC[b.src.hours]}; hours pace ${b.src.hoursPace === "public" ? "this page's estimate for the last 90 days" : b.average ? "the year's average" : SRC[b.src.hoursPace]}.`;

  $("fName").hidden = !rec.manual || !!demo;
  $("fFirst").hidden = !rec.manual;
  $("studioTitle").textContent = rec.manual ? "Your YouTube Studio numbers" : "Make the standing exact with your YouTube Studio numbers";
  $("studioSub").textContent = rec.manual
    ? "Fill in what you have. Subscribers and the 365-day watch hours give the standing; the two 28-day figures give the pace and the date. Everything stays in this browser."
    : "YouTube does not publish watch hours, so the figures above are an estimate until you add your own. Fill in what you have; every box is optional and stays in this browser.";
  drawCard(m);
}

function fillStudio(rec) {
  const st = rec.studio || {};
  $("sName").value = rec.manual && rec.title !== "My channel" && !demo ? rec.title : "";
  for (const [id, k] of [["sSubs", "subs"], ["sH365", "h365"], ["sH28", "h28"], ["sS28", "s28"], ["sShorts", "shorts90"]]) { $(id).value = num(st[k]) ? String(st[k]) : ""; $(id).classList.remove("bad"); $(id).removeAttribute("aria-invalid"); }
  $("sFirst").value = st.first || "";
  $("studioState").textContent = ""; $("studioState").classList.remove("bad");
}

/* ---------- The picture ---------- */
const HEAD = '"Oswald", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
const BODY = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const INK = "#121315", PANEL = "#1A1C1F", WHITE = "#F1EDE6", DIM = "#A9A49B", ORANGE = "#FF5A36", GREEN = "#7FC8A9", RAIL = "#2E3136";

function roundRect(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function tracked(g, text, x, y, font, colour, gap) {   // spaced capitals, drawn letter by letter so every browser spaces them the same
  g.font = font; g.fillStyle = colour; g.textAlign = "left";
  for (const ch of text) { g.fillText(ch, x, y); x += g.measureText(ch).width + gap; }
  return x;
}
function fitSize(g, lines, maxW, size, min, weight, family) {
  for (; size > min; size -= 2) { g.font = `${weight} ${size}px ${family}`; if (lines.every(t => g.measureText(t).width <= maxW)) break; }
  return size;
}
function clip(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

/* One number on the picture: label, the figure against its target, a bar, and what the pace says. pct is null when the figure is not known. */
function panel(g, y, label, tag, have, target, pct, met, line, band, rough) {
  const x = 72, w = 936, px = x + 36, pw = w - 72;
  g.fillStyle = PANEL; roundRect(g, x, y, w, 240, 28); g.fill();
  tracked(g, label, px, y + 46, `500 23px ${MONO}`, DIM, 3);
  if (tag) { g.font = `500 23px ${MONO}`; g.textAlign = "right"; g.fillStyle = DIM; g.fillText(tag, px + pw, y + 46); }
  const pctText = pct == null || rough ? "" : pct + "%", ofText = " / " + target;
  g.font = `500 54px ${HEAD}`; const pctW = g.measureText(pctText).width;
  let size = 92;
  for (; size > 52; size -= 4) {
    g.font = `600 ${size}px ${HEAD}`; const a = g.measureText(have).width;
    g.font = `400 ${Math.round(size / 2)}px ${HEAD}`; if (a + g.measureText(ofText).width <= pw - pctW - 30) break;
  }
  g.textAlign = "left"; g.fillStyle = WHITE; g.font = `600 ${size}px ${HEAD}`; g.fillText(have, px, y + 144);
  const hx = px + g.measureText(have).width;
  g.fillStyle = DIM; g.font = `400 ${Math.round(size / 2)}px ${HEAD}`; g.fillText(ofText, hx, y + 144);
  g.textAlign = "right"; g.fillStyle = met ? GREEN : WHITE; g.font = `500 54px ${HEAD}`; g.fillText(pctText, px + pw, y + 144);
  const by = y + 164;
  g.fillStyle = RAIL; roundRect(g, px, by, pw, 16, 8); g.fill();
  const from = band ? C.clamp(band.low / band.target, 0, 1) : 0, to = band ? C.clamp(band.high / band.target, 0, 1) : 0, bw = Math.max(16, pw * (to - from));
  if (to > from) { g.globalAlpha = .34; g.fillStyle = ORANGE; roundRect(g, px + pw * from, by, bw, 16, 8); g.fill(); g.globalAlpha = 1; }
  if (pct > 0) { g.fillStyle = met ? GREEN : ORANGE; roundRect(g, px, by, Math.max(16, pw * Math.min(pct, 100) / 100), 16, 8); g.fill(); }
  if (to > from) { g.strokeStyle = WHITE; g.lineWidth = 3; roundRect(g, px + pw * from, by - 5, bw, 26, 13); g.stroke(); }   // the range, drawn over the fill so it stays visible
  g.textAlign = "left"; g.fillStyle = WHITE; g.font = `500 31px ${BODY}`; g.fillText(clip(g, line, pw), px, y + 218);
}

/* The page's own address, printed on the picture only when it is served from a real site. */
function siteLabel() {
  if (!/^https?:$/.test(location.protocol)) return "";
  const h = location.hostname;
  if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":")) return "";
  return location.host + location.pathname.replace(/\/(index\.html)?$/, "");
}

function drawCard(m) {
  const cv = $("card"), g = cv.getContext("2d"), W = 1080, M = 72, {o, b, track, id, ph, rec} = m;
  g.textBaseline = "alphabetic"; g.globalAlpha = 1; g.textAlign = "left";
  g.fillStyle = INK; g.fillRect(0, 0, W, 1350);
  tracked(g, "WILL MY CHANNEL QUALIFY?", M, 104, `500 26px ${MONO}`, DIM, 3.5);
  g.fillStyle = ORANGE; g.beginPath(); g.arc(W - M - 14, 95, 14, 0, Math.PI * 2); g.fill();

  const pic = m.verdict.pic, size = fitSize(g, pic, W - 2 * M, 136, 72, 700, HEAD);
  g.font = `700 ${size}px ${HEAD}`;
  g.fillStyle = WHITE; g.fillText(pic[0], M, 132 + size);
  g.fillStyle = m.verdict.tone === "good" ? GREEN : ORANGE; g.fillText(pic[1], M, 132 + size * 2.02);

  const named = $("showName").checked && !!rec.title && !(rec.manual && rec.title === "My channel");
  g.fillStyle = WHITE; g.font = `600 36px ${BODY}`;
  if (named) g.fillText(clip(g, rec.title, W - 2 * M), M, 462);
  g.fillStyle = DIM; g.font = `400 29px ${BODY}`; g.fillText(PIC_TRACK[id](ph), M, named ? 504 : 492);

  const s = o.subs, h = o.hours, pctOf = (v, t, met) => met ? 100 : C.clamp(Math.floor(v / t * 100), 0, 99);
  panel(g, 532, "SUBSCRIBERS", "", s ? big(s.have) : "?", n0(track.subs), s ? pctOf(s.have, track.subs, s.met) : null, !!(s && s.met), s ? SIDE.subs(m) : "Subscriber count needed");
  panel(g, 788, "WATCH HOURS · LAST 365 DAYS", m.est && h ? "ESTIMATE" : "", h ? (m.est ? "~" + approxVs(h.have, track.hours) : big(h.have)) : "?", n0(track.hours), h && !m.unsure ? pctOf(h.have, track.hours, h.met) : null, !!(h && h.met) && !m.unsure,
    h || o.shortsMet ? SIDE.hours(m) : "Watch hours needed", m.est && h && (!h.met || m.unsure) && b.range ? {low: b.range.low, high: b.range.high, target: track.hours} : null, m.est);

  /* what it takes, or what comes next */
  const kind = m.verdict.kind, rows = [];
  let head = "NEXT";
  if (kind === "met") rows.push("Apply in YouTube Studio, under Earn.", "YouTube reviews every channel before it can earn.");
  else if (kind === "close") rows.push("The Earn tab in YouTube Studio has the real figure.");
  else if (kind === "uploads") rows.push(`${track.uploads} public uploads in the last ${track.uploadDays} days are needed too.`);
  else if (kind === "pace" && m.need.t > 0) {
    head = `TO BE THERE BY ${fmtDay(m.need.goal).toUpperCase()}`;
    if (s && !s.met && m.need.subs != null) rows.push(`${n0(Math.ceil(m.need.subs * 28 - 1e-9))} subscribers every 28 days` + (s.pace != null ? ` (now ${n1(s.pace * 28)})` : ""));
    if (h && (!m.watchDone || m.need.hoursSlip) && m.need.hours != null) rows.push(`${n1(m.need.hours * 28)} watch hours every 28 days (now ${m.est ? "about " : ""}${n1(h.pace * 28)})`);
  }
  if (rows.length) {
    tracked(g, head, M, 1080, `500 23px ${MONO}`, DIM, 3);
    g.fillStyle = WHITE; g.font = `500 30px ${BODY}`;
    rows.forEach((r, i) => g.fillText(clip(g, r, W - 2 * M), M, 1124 + i * 40));
  }

  g.fillStyle = RAIL; g.fillRect(M, 1204, W - 2 * M, 2);
  const src = demo ? "example numbers" : b.src.hours === "studio" ? "numbers from YouTube Studio" : b.src.hours === "public" ? "estimate from public data" : "numbers typed in";
  g.fillStyle = DIM; g.font = `400 24px ${BODY}`;
  g.fillText(clip(g, `${m.t0 === m.now ? "Checked" : "Numbers from"} ${fmtDay(m.t0)} · ${src} · not affiliated with YouTube`, W - 2 * M), M, 1250);
  g.fillStyle = WHITE; g.font = `600 25px ${BODY}`; g.fillText("Made by Offscreen (@offscreenhq)", M, 1290);
  const site = siteLabel();
  if (site) { g.fillStyle = DIM; g.font = `400 24px ${BODY}`; g.textAlign = "right"; g.fillText(clip(g, site, 470), W - M, 1290); g.textAlign = "left"; }
  cv.setAttribute("aria-label", `Picture of the result: ${m.verdict.title}`);
}

function cardBlob() { return new Promise((res, rej) => $("card").toBlob(b => b ? res(b) : rej(new Error("no picture")), "image/png")); }
function shareMsg(msg, bad) { const s = $("shareState"); s.textContent = msg; s.classList.toggle("bad", !!bad); }

/* ---------- Wiring ---------- */
async function runCheck(input) {
  if (busy) return;
  setBusy(true); setStatus("starting…");
  try {
    const {rec, saved} = await checkChannel(input, msg => setStatus(msg));
    demo = null; current = rec.id; LS.set("wmcq.current", current);
    $("chanInput").value = "";
    setStatus(saved ? "" : STORE_FAIL, !saved);
    fillStudio(rec); render();
    $("resultCard").scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start"});
    setBusy(false); focusResult(); return;
  } catch (e) { setStatus(e.message || "Something went wrong.", true); }
  setBusy(false);
}
function focusResult() { const v = $("verdict"); v.tabIndex = -1; v.focus({preventScroll: true}); }
function fillOrHide() { const r = getRec(); if (r) fillStudio(r); render(); }

$("checkForm").addEventListener("submit", e => { e.preventDefault(); const v = $("chanInput").value; if (v.trim()) runCheck(v); else $("chanInput").focus(); });
$("recheckBtn").addEventListener("click", () => { const r = getRec(); if (r && !r.manual) runCheck(r.id); });
$("removeBtn").addEventListener("click", () => {
  if (demo) { demo = null; fillOrHide(); return; }
  const r = getRec(); if (!r || !confirm(`Remove ${r.manual ? "your numbers" : r.title} from this browser?`)) return;
  const all = store.all(); delete all[r.id]; store.save(all);
  memory = null; current = Object.keys(all).find(id => cleanRec(all[id])) || null;
  if (current) LS.set("wmcq.current", current); else LS.del("wmcq.current");
  fillOrHide();
});
$("chanSel").addEventListener("change", () => { demo = null; current = $("chanSel").value; LS.set("wmcq.current", current); fillOrHide(); });
$("manualBtn").addEventListener("click", () => {
  demo = null;
  if (!cleanRec(store.all().manual)) putRec(cleanRec({id: "manual", title: "My channel", studio: {}}));
  current = "manual"; LS.set("wmcq.current", current);
  setStatus(""); fillOrHide();
  $("studioCard").scrollIntoView({block: "start"}); $("sSubs").focus({preventScroll: true});
});
$("demoBtn").addEventListener("click", () => { demo = demoRec(); setStatus(""); fillStudio(demo); render(); $("resultCard").scrollIntoView({block: "start"}); focusResult(); });

$("tracks").addEventListener("click", e => { const b = e.target.closest("[data-track]"); if (b) { trackId = b.dataset.track; render(); $("tracks").querySelector('[aria-checked="true"]').focus(); } });
$("tracks").addEventListener("keydown", e => {
  const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
  if (!step || !lastModel) return;
  e.preventDefault();
  const ids = lastModel.ids; trackId = ids[(ids.indexOf(trackId) + step + ids.length) % ids.length];
  render(); $("tracks").querySelector('[aria-checked="true"]').focus();
});
$("goalSel").addEventListener("change", () => { LS.set("wmcq.goal", +$("goalSel").value); render(); });

$("studioForm").addEventListener("submit", e => {
  e.preventDefault();
  const rec = getRec(); if (!rec) return;
  const say = (msg, bad) => { $("studioState").textContent = msg; $("studioState").classList.toggle("bad", !!bad); };
  const st = {}, wrong = [];
  for (const [id, k, signed, label] of [["sSubs", "subs", false, "Subscribers now"], ["sH365", "h365", false, "Watch hours, last 365 days"], ["sH28", "h28", false, "Watch hours, last 28 days"], ["sS28", "s28", true, "Subscribers gained"], ["sShorts", "shorts90", false, "Shorts views"]]) {
    const raw = $(id).value.trim(), v = raw ? C.parseNumber(raw, signed) : null, bad = !!raw && v == null;
    $(id).classList.toggle("bad", bad); if (bad) { $(id).setAttribute("aria-invalid", "true"); wrong.push(label); } else $(id).removeAttribute("aria-invalid");
    if (v != null) st[k] = k === "subs" ? Math.floor(v) : v;
  }
  if (wrong.length) { say(`Not a number: ${wrong.join(", ")}. Use digits, like 2140 or 2,140.`, true); return; }
  if (num(st.h28) && num(st.h365) && st.h28 > st.h365) { $("sH28").classList.add("bad"); say("The last 28 days cannot hold more watch hours than the last 365. Check the two figures.", true); return; }
  if (rec.manual && $("sFirst").value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec($("sFirst").value);
    if (!m || C.dayNumber(+m[1], +m[2], +m[3]) > today()) { say("The first video's date cannot be in the future.", true); return; }
    st.first = $("sFirst").value;
  }
  const any = Object.keys(st).length > 0;
  if (any) st.t = Date.now();
  rec.studio = st;
  if (rec.manual && !demo) rec.title = $("sName").value.trim().slice(0, 60) || "My channel";
  const ok = !!demo || putRec(rec);
  render();
  say(any ? (ok ? "Using your numbers." : "Using your numbers. " + STORE_FAIL) : rec.manual ? "Nothing entered yet." : "Nothing entered, so the answer uses public data only.", !ok);
  if (any) { $("resultCard").scrollIntoView({block: "start"}); focusResult(); }
});
$("studioClear").addEventListener("click", () => {
  const rec = getRec(); if (!rec) return;
  rec.studio = {}; if (!demo) putRec(rec);
  fillStudio(rec); render(); $("studioState").textContent = "Cleared.";
});

$("showName").checked = LS.get("wmcq.showName", true) !== false;
$("showName").addEventListener("change", () => { LS.set("wmcq.showName", $("showName").checked); if (lastModel) drawCard(lastModel); });
$("dlBtn").addEventListener("click", async () => {
  try {
    const a = document.createElement("a"), url = URL.createObjectURL(await cardBlob());
    a.href = url; a.download = "will-my-channel-qualify.png";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    shareMsg("Saved to your downloads.");
  } catch (e) { shareMsg("This browser would not make the picture.", true); }
});
if (!(navigator.clipboard && window.ClipboardItem)) $("copyBtn").hidden = true;
$("copyBtn").addEventListener("click", async () => {
  try { await navigator.clipboard.write([new ClipboardItem({"image/png": cardBlob()})]); shareMsg("Copied. Paste it into a post or a message."); }
  catch (e) { shareMsg("This browser would not copy it. Use Download picture instead.", true); }
});

function keyMsg(msg) { const k = $("keyState"); if (msg) { k.dataset.msg = "1"; k.textContent = msg; } else delete k.dataset.msg; $("keyInput").value = ""; render(); }
$("keySave").addEventListener("click", async () => {
  const k = $("keyInput").value.trim(); if (!k) { $("keyInput").focus(); return; }
  const kept = LS.set("wmcq.key", k); memKey = kept ? "" : k;
  const visit = "This browser would not store it, so it is kept only until the page closes.";
  keyMsg("Testing the key…");
  try { await yt("i18nLanguages", {part: "snippet", hl: "en", fields: "items(id)"}, k); keyMsg(kept ? `Key saved and working (ends in …${k.slice(-4)}).` : `Key working (ends in …${k.slice(-4)}). ${visit}`); setStatus(""); }
  catch (e) { keyMsg(kept ? `Key saved, but the test call failed: ${e.message}` : `The test call failed: ${e.message} ${visit}`); }
});
$("keyForget").addEventListener("click", () => { LS.del("wmcq.key"); memKey = ""; keyMsg(""); });

const ICON = {light: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="3.6"/><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4"/></svg>', dark: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7z"/></svg>'};
function isDark() { const t = document.documentElement.dataset.theme; return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; }
function showTheme() { $("themeBtn").innerHTML = isDark() ? ICON.light : ICON.dark; }
const savedTheme = LS.get("wmcq.theme", null);
if (savedTheme === "light" || savedTheme === "dark") document.documentElement.dataset.theme = savedTheme;
$("themeBtn").addEventListener("click", () => { const next = isDark() ? "light" : "dark"; document.documentElement.dataset.theme = next; LS.set("wmcq.theme", next); showTheme(); });
showTheme();

if (!getRec()) current = null;
fillOrHide();
/* the picture's headline font arrives after the first drawing: draw again once it is here (system fonts stand in if it never does) */
if (document.fonts && document.fonts.load) {
  Promise.all([document.fonts.load('700 100px "Oswald"'), document.fonts.load('600 100px "Oswald"'), document.fonts.load('500 56px "Oswald"'), document.fonts.load('400 52px "Oswald"')])
    .then(() => { if (lastModel) drawCard(lastModel); }).catch(() => {});
}
