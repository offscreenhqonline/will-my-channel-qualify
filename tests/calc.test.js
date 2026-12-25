"use strict";
/* Run with: node --test tests/ */
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../calc.js");

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const T = C.RULES.tracks;
const day = (y, m, d) => C.dayNumber(y, m, d);
const NOW = Date.UTC(2026, 11, 25, 12);                 // a fixed "now" for the public-data sums
const ago = days => NOW - days * C.DAY;

test("entry numbers match YouTube Help as read on 25 December 2026", () => {
  assert.deepEqual(T.next, {subs: 1000, hours: 8000, shorts: 20e6});
  assert.deepEqual(T.now, {subs: 1000, hours: 4000, shorts: 10e6});
  assert.deepEqual(T.fan, {subs: 500, hours: 3000, shorts: 3e6, uploads: 3, uploadDays: 90});
  assert.deepEqual(C.RULES.change, [2027, 2, 1]);
  assert.equal(C.WINDOW, 365);
  assert.equal(C.SHORTS_WINDOW, 90);
});

test("phase: days left to the change, either side of 1 February 2027", () => {
  assert.deepEqual(pick(C.phase(day(2026, 12, 25))), {daysLeft: 38, before: true});
  assert.deepEqual(pick(C.phase(day(2027, 1, 31))), {daysLeft: 1, before: true});
  assert.deepEqual(pick(C.phase(day(2027, 2, 1))), {daysLeft: 0, before: false});
  assert.deepEqual(pick(C.phase(day(2027, 2, 2))), {daysLeft: -1, before: false});
  assert.equal(C.phase(day(2026, 12, 25)).lastOldDay, day(2027, 1, 31));
  function pick(p) { return {daysLeft: p.daysLeft, before: p.before}; }
});

test("calendar days survive daylight saving and month ends", () => {
  for (const [y, m, d] of [[2027, 3, 14], [2027, 3, 28], [2027, 11, 7], [2028, 2, 29], [2026, 12, 31]]) {
    const back = C.dateOfDay(day(y, m, d));
    assert.deepEqual([back.getFullYear(), back.getMonth() + 1, back.getDate()], [y, m, d]);
    assert.equal(C.dayOf(new Date(y, m - 1, d, 23, 59)), day(y, m, d));
  }
  assert.equal(day(2027, 2, 1) - day(2026, 12, 25), 38);
});

test("typed numbers", () => {
  const cases = {"1,234": 1234, "1 234": 1234, "12,34,567": 1234567, "2.1K": 2100, "1.234,5": 1234.5, "1,234.5": 1234.5,
    "0.5": 0.5, ".5": 0.5, "5.": 5, "1,23": 1.23, "3m": 3e6, "1.234k": 1234, "1,2k": 1200, "8000": 8000, "+12": 12, "0": 0, "0.500": 0.5, "0,750": 0.75};
  for (const [raw, want] of Object.entries(cases)) near(C.parseNumber(raw), want);
  for (const bad of ["", "abc", "1,234,5", "1.2.3", "12k3", "k", "1..2", "--5", "1e5", null, undefined]) assert.equal(C.parseNumber(bad), null, String(bad));
  assert.equal(C.parseNumber("-5"), null);
  assert.equal(C.parseNumber("-5", true), -5);
  assert.equal(C.parseNumber("−12", true), -12);
});

test("rolling total: today it is the total, after a year it is 365 days of the pace", () => {
  const h = {total: 3000, recent: 280, n: 28};
  near(C.rollingAt(h, 0), 3000);
  near(C.rollingAt(h, 365), 3650);
  near(C.rollingAt(h, 400), 3650);
  near(C.rollingAt(h, 337), 3650);                       // the old hours are gone once the last 28 days reach the far edge
  near(C.rollingAt(h, 100, 0), 280 + (3000 - 280) / 337 * 237);   // earn nothing: only the hours still inside the window
  near(C.rollingAt(h, 365, 0), 0);
});

test("ten hours a day never gets past 3,650", () => {
  const o = C.hoursOutlook({total: 3000, recent: 280, n: 28}, 8000);
  assert.equal(o.met, false);
  assert.equal(o.days, null);
  near(o.pace, 10);
  near(o.settle, 3650);
  near(o.hold, 8000 / 365);
});

test("a pace above the hold pace gets there, on the day the sums say", () => {
  const h = {total: 2000, recent: 840, n: 28};           // 30 hours a day
  const o = C.hoursOutlook(h, 8000);
  const d = (2000 - 840) / 337;
  near(o.days, 6000 / (30 - d));
  near(C.rollingAt(h, o.days), 8000, 1e-6);
  assert.ok(o.days < 337);
});

test("a pace exactly at the hold pace arrives as the old hours run out", () => {
  const q = 8000 / 365;
  const o = C.hoursOutlook({total: 1000, recent: q * 28, n: 28}, 8000);
  near(o.days, 337, 1e-6);
});

test("already there: met, and it says when the total would slip", () => {
  const steady = C.hoursOutlook({total: 8000, recent: 8000 / 365 * 28, n: 28}, 8000);
  assert.equal(steady.met, true);
  assert.equal(steady.days, 0);
  assert.equal(steady.slip, null);
  const fading = C.hoursOutlook({total: 8500, recent: 280, n: 28}, 8000);
  assert.equal(fading.met, true);
  near(fading.slip, 500 / ((8500 - 280) / 337 - 10));
});

test("a channel under a year old keeps its early hours until they turn 365 days old", () => {
  const young = {total: 7000, recent: 300, n: 28, span: 120};
  near(C.hoursOutlook(young, 8000).days, 1000 / (300 / 28));          // nothing falls out for 245 days
  assert.equal(C.hoursOutlook({...young, span: 365}, 8000).days, null); // the same numbers on a full year: falling
  near(C.rollingAt(young, 245), 7000 + 300 / 28 * 245);
  near(C.rollingAt(young, 365), 300 / 28 * 365);
  const brandNew = C.tidy({total: 60, recent: 50, n: 28, span: 20});     // both windows cover its whole life
  assert.equal(brandNew.recent, 60);
  assert.equal(brandNew.n, 20);
});

test("pace needed by a date puts the total exactly on the target that day", () => {
  const shapes = [{total: 2140, recent: 210, n: 28}, {total: 500, recent: 400, n: 90}, {total: 3900, recent: 100, n: 28, span: 200}, {total: 0, recent: 0, n: 28}];
  for (const h of shapes) for (const t of [1, 37, 120, 300, 340, 364, 365, 500]) for (const target of [3000, 4000, 8000]) {
    const p = C.hoursPaceBy(h, target, t);
    if (p > 0) near(C.rollingAt(h, t, p), target, 1e-6);
    else assert.ok(C.rollingAt(h, t, 0) >= target - 1e-6);
  }
  near(C.hoursPaceBy({total: 0, recent: 0, n: 28}, 8000, 365), 8000 / 365);
  near(C.hoursPaceBy({total: 5000, recent: 500, n: 28}, 8000, 900), 8000 / 365);
  assert.equal(C.hoursPaceBy({total: 0, recent: 0, n: 28}, 8000, 0), null);
});

test("subscribers are a straight line", () => {
  near(C.subsOutlook(612, 4, 1000).days, 97);
  assert.equal(C.subsOutlook(612, 0, 1000).days, null);
  assert.equal(C.subsOutlook(612, -2, 1000).days, null);
  assert.equal(C.subsOutlook(612, null, 1000).pace, null);
  assert.equal(C.subsOutlook(1000, 0, 1000).met, true);
  near(C.subsPaceBy(612, 1000, 37), 388 / 37);
  assert.equal(C.subsPaceBy(1200, 1000, 37), 0);
});

test("outlook: met, on pace, stalled and unknown", () => {
  const hours = {total: 2000, recent: 840, n: 28};
  const on = C.outlook(T.next, {subs: 612, subsPerDay: 4, hours});
  assert.equal(on.status, "onpace");
  assert.equal(on.last, "hours");
  near(on.days, C.hoursOutlook(hours, 8000).days);
  assert.equal(C.outlook(T.next, {subs: 100, subsPerDay: 1, hours}).last, "subs");

  assert.equal(C.outlook(T.next, {subs: 1500, subsPerDay: 0, hours: {total: 9000, recent: 700, n: 28}}).status, "met");

  const slow = C.outlook(T.next, {subs: 612, subsPerDay: 4, hours: {total: 3000, recent: 280, n: 28}});
  assert.equal(slow.status, "stalled");
  assert.equal(slow.last, "hours");
  assert.deepEqual(slow.why, {subs: null, hours: "short"});
  assert.deepEqual(C.outlook(T.next, {subs: 612, subsPerDay: null, hours}).why, {subs: "nopace", hours: null});
  assert.deepEqual(C.outlook(T.next, {subs: 612, subsPerDay: 0, hours: {total: 3000, recent: 280, n: 28}}).why, {subs: "flat", hours: "short"});

  assert.equal(C.outlook(T.next, {subs: null, hours}).missing, "subs");
  assert.equal(C.outlook(T.next, {subs: 612, subsPerDay: 4, hours: null}).missing, "hours");
});

test("outlook: both numbers have to be there on the same day", () => {
  /* hours are there today but fading (10 a day settles at 3,650); subscribers need 400 days */
  const fading = {total: 8500, recent: 280, n: 28};
  const slow = C.outlook(T.next, {subs: 600, subsPerDay: 1, hours: fading});
  assert.equal(slow.status, "stalled");
  assert.deepEqual(slow.why, {subs: null, hours: "slips"});
  assert.equal(slow.last, "hours");
  /* the same hours with subscribers arriving before the slip (about day 34): on pace */
  const quick = C.outlook(T.next, {subs: 600, subsPerDay: 20, hours: fading});
  assert.equal(quick.status, "onpace");
  near(quick.days, 20);
  assert.ok(C.hoursOutlook(fading, 8000).slip > 20);
  /* a young channel whose total peaks over the target and then falls back before the subscribers arrive */
  const young = {total: 7000, recent: 300, n: 28, span: 120};
  assert.ok(C.hoursOutlook(young, 8000).days < 100);
  assert.ok(C.rollingAt(young, 364) < 8000);
  assert.equal(C.outlook(T.next, {subs: 100, subsPerDay: 2.5, hours: young}).status, "stalled");       // subscribers on day 360
  assert.equal(C.outlook(T.next, {subs: 100, subsPerDay: 9, hours: young}).status, "onpace");          // subscribers on day 100
  /* a steady channel holds its hours, however long the subscribers take */
  assert.equal(C.outlook(T.next, {subs: 600, subsPerDay: 0.5, hours: {total: 9000, recent: 700, n: 28}}).status, "onpace");
  /* subscribers there today but falling, hours still to come */
  const losing = C.outlook(T.next, {subs: 1010, subsPerDay: -1, hours: {total: 2000, recent: 840, n: 28}});
  assert.equal(losing.status, "stalled");
  assert.deepEqual(losing.why, {subs: "slips", hours: null});
  assert.equal(C.outlook(T.next, {subs: 5000, subsPerDay: -1, hours: {total: 2000, recent: 840, n: 28}}).status, "onpace");
  /* the Shorts route needs no hours: the sums give a date, and the page says it holds only if the Shorts views do (they are not projected) */
  assert.equal(C.outlook(T.next, {subs: 600, subsPerDay: 1, hours: fading, shorts90: 21e6}).status, "onpace");
});

test("outlook: the Shorts route stands in for watch hours", () => {
  const viaShorts = C.outlook(T.next, {subs: 2000, subsPerDay: 0, hours: null, shorts90: 21e6});
  assert.equal(viaShorts.status, "met");
  assert.equal(viaShorts.shortsMet, true);
  assert.equal(C.outlook(T.next, {subs: 2000, subsPerDay: 0, hours: null, shorts90: 19e6}).missing, "hours");
  assert.equal(C.outlook(T.now, {subs: 2000, subsPerDay: 0, hours: {total: 10, recent: 1, n: 28}, shorts90: 10e6}).status, "met");
  const subsLast = C.outlook(T.next, {subs: 400, subsPerDay: 10, hours: null, shorts90: 25e6});
  assert.equal(subsLast.status, "onpace");
  near(subsLast.days, 60);
});

test("the old numbers: on or before 31 January counts, 1 February does not", () => {
  const left = 38;                                       // 25 December 2026
  assert.equal(C.beforeChange({status: "onpace", days: 30}, left), true);
  assert.equal(C.beforeChange({status: "onpace", days: 36.2}, left), true);    // lands on 31 January
  assert.equal(C.beforeChange({status: "onpace", days: 37.5}, left), false);   // lands on 1 February
  assert.equal(C.beforeChange({status: "onpace", days: 38}, left), false);
  assert.equal(C.beforeChange({status: "met", days: 0}, left), true);
  assert.equal(C.beforeChange({status: "stalled", days: null}, left), false);
  assert.equal(C.beforeChange({status: "onpace", days: 0.2}, 1), false);        // on 31 January, tomorrow is too late
});

test("public estimate: newer videos count in full, older ones by a share that fades with age", () => {
  const videos = [
    {id: "a", t: ago(10), s: 600, v: 1000},              // 10 minutes: 35% is 210 s a view
    {id: "b", t: ago(200), s: 7200, v: 100},             // 2 hours: capped at 480 s a view
    {id: "c", t: ago(730), s: 600, v: 50000},            // twice the window old: a share of its views
    {id: "d", t: ago(5), s: 0, v: 999},                  // a live stream still running: no length yet
    {id: "e", t: ago(-2), s: 600, v: 5}                  // dated in the future: ignored
  ];
  const e = C.estimate(videos, NOW);
  near(C.shareInside(730, 365, "high"), 0.5);            // steady trickle: half the views in the later half of its life
  near(C.shareInside(730, 365, "mid"), 1 - Math.SQRT1_2);
  near(C.shareInside(730, 365, "low"), 1 - Math.pow(0.5, 0.25));
  assert.equal(C.shareInside(365, 365, "mid"), 1);
  assert.ok(C.shareInside(366, 365, "mid") > 0.94);      // no cliff at the edge of the window
  near(C.shareInside(36500, 90, "mid") / C.shareInside(36500, 365, "mid"), 90 / 365, 1e-3);   // a very old video earns evenly inside the year
  const old = k => 50000 * C.shareInside(730, 365, k), tail = (age, k) => C.shareInside(age, 90, k);
  near(e.h365.mid, (1000 * 210 + 100 * 480 + old("mid") * 210) / 3600);
  near(e.h365.low, (1000 * 120 + 100 * 240 + old("low") * 120) / 3600);
  near(e.h365.high, (1000 * 300 + 100 * 720 + old("high") * 300) / 3600);
  near(e.h90.mid, (1000 * 210 + 100 * 480 * tail(200, "mid") + 50000 * 210 * tail(730, "mid")) / 3600);
  near(e.views90, 1000 + 100 * tail(200, "mid") + 50000 * tail(730, "mid"));
  near(e.olderHours, old("mid") * 210 / 3600);
  assert.deepEqual([e.in365, e.in90, e.older, e.olderViews], [2, 1, 1, 50000]);
  near(e.firstAge, 730);
  assert.ok(e.h365.low < e.h365.mid && e.h365.mid < e.h365.high);
  assert.ok(e.h90.mid < e.h365.mid);
  assert.deepEqual(C.estimate([], NOW).h365, {low: 0, mid: 0, high: 0});
  /* one video from 2005 with a vast view count: the range is wide, and says so */
  const zoo = C.estimate([{id: "z", t: ago(7900), s: 19, v: 450e6}], NOW);
  assert.ok(zoo.h365.low < 8000 && zoo.h365.high > 8000);
});

test("span: a full year unless every video is newer and the list is complete", () => {
  assert.equal(C.spanOf(C.estimate([{id: "a", t: ago(40), s: 600, v: 10}], NOW), true), 40);
  assert.equal(C.spanOf(C.estimate([{id: "a", t: ago(40), s: 600, v: 10}], NOW), false), 365);
  assert.equal(C.spanOf(C.estimate([{id: "a", t: ago(40), s: 600, v: 10}, {id: "b", t: ago(900), s: 600, v: 10}], NOW), true), 365);
  assert.equal(C.spanOf(C.estimate([], NOW), true), 365);
  assert.equal(C.spanOf(null, true), 365);
  assert.equal(C.spanOf(C.estimate([{id: "a", t: ago(0.2), s: 600, v: 10}], NOW), true), 7);     // newer than a week counts as a week
});

test("measured: views gained between two checks", () => {
  const before = {t: ago(7), subs: 600, lf: {a: 900, b: 100, constructor: 10}};
  const videos = [
    {id: "a", t: ago(30), s: 600, v: 1000},              // +100 views
    {id: "b", t: ago(200), s: 7200, v: 90},              // a count that went down: no gain
    {id: "n", t: ago(2), s: 600, v: 40},                 // published after the earlier check: all 40 count
    {id: "old", t: ago(300), s: 600, v: 5000},           // existed then but was not held: left out
    {id: "constructor", t: ago(50), s: 600, v: 30}       // an id that is also an object property name: +20
  ];
  const m = C.measured(before, videos, NOW, 614);
  near(m.days, 7);
  assert.equal(m.views, 160);
  assert.equal(m.videos, 4);
  near(m.hours.mid, 160 * 210 / 3600);
  near(m.subsPerDay, 2);
  assert.equal(C.measured({t: ago(7), subs: null, lf: {}}, videos, NOW, 614).subsPerDay, null);
  assert.equal(C.measured({t: ago(7), lf: {toString: 5}}, [{id: "toString", t: ago(9), s: 600, v: 8}], NOW, null).views, 3);
});

test("baseline: the saved check nearest 28 days old, between 3 and 60 days", () => {
  const snaps = [1, 2.5, 6, 20, 33, 70].map(d => ({t: ago(d), d}));
  assert.equal(C.pickBaseline(snaps, NOW).d, 33);
  assert.equal(C.pickBaseline(snaps.slice(0, 3), NOW).d, 6);
  assert.equal(C.pickBaseline(snaps.slice(0, 2), NOW), null);
  assert.equal(C.pickBaseline([], NOW), null);
});

test("public subscriber pace: lifetime subscribers per view times recent views a day", () => {
  near(C.publicSubsPace(600, 80000, 20000, 90), 600 / 80000 * 20000 / 90);
  assert.equal(C.publicSubsPace(600, 0, 20000, 90), null);
  assert.equal(C.publicSubsPace(null, 80000, 20000, 90), null);
  assert.equal(C.publicSubsPace(600, 80000, 0, 90), 0);
});

test("basis: Studio numbers win, then a measured change, then the public estimate", () => {
  const est = C.estimate([{id: "a", t: ago(10), s: 600, v: 6000}, {id: "b", t: ago(200), s: 600, v: 12000}], NOW);   // 1,050 h in the year
  const recent = 350 + 700 * C.shareInside(200, 90, "mid");                // the newer video in full, a share of the one from 200 days ago
  near(est.h365.mid, 1050); near(est.h90.mid, recent);
  const meas = {days: 7, hours: {low: 20, mid: 35, high: 50}, subsPerDay: 2};

  const pub = C.basis({subs: 612, publicPace: 1.5, est});
  assert.deepEqual(pub.src, {subs: "public", subsPace: "public", hours: "public", hoursPace: "public"});
  near(pub.hours.total, 1050); near(pub.hours.recent, recent); assert.deepEqual([pub.hours.n, pub.hours.span], [90, 365]);
  assert.deepEqual(pub.range, {low: est.h365.low, high: est.h365.high});

  const m = C.basis({subs: 612, publicPace: 1.5, est, meas});
  assert.deepEqual(m.src, {subs: "public", subsPace: "measured", hours: "public", hoursPace: "measured"});
  assert.deepEqual(m.hours, {total: 1050, recent: 35, n: 7, span: 365});
  near(m.subsPerDay, 2);
  assert.equal(C.basis({subs: 612, est, meas: {...meas, days: 1}}).src.hoursPace, "public");    // a check from yesterday is too close to measure

  const all = C.basis({subs: 612, publicPace: 1.5, est, meas, studio: {subs: 640, h365: 2140, h28: 210, s28: 56, shorts90: 5e5}});
  assert.deepEqual(all.src, {subs: "studio", subsPace: "studio", hours: "studio", hoursPace: "studio"});
  assert.deepEqual(all.hours, {total: 2140, recent: 210, n: 28, span: 365});
  near(all.subsPerDay, 2);
  assert.equal(all.subs, 640);
  assert.equal(all.shorts90, 5e5);
  assert.equal(all.range, null);

  const shape = C.basis({subs: 612, est, studio: {h365: 2100}});          // the Studio total, with the public shape of the year
  near(shape.hours.total, 2100); near(shape.hours.recent, 2100 * recent / 1050); assert.equal(shape.hours.n, 90);
  assert.equal(shape.src.hoursPace, "public");

  const bare = C.basis({studio: {subs: 612, h365: 2100}});               // no key and nothing recent: an average, flagged
  assert.equal(bare.average, true);
  near(bare.hours.recent / bare.hours.n, 2100 / 365);
  assert.equal(C.hoursOutlook(bare.hours, 8000).days, null);

  near(C.basis({studio: {subs: 1, h365: 100, h28: 250}}).hours.recent, 100);   // 28 days cannot hold more than the year
  near(C.basis({subs: 1, est, studio: {h28: 2000}}).hours.total, 2000);         // nor the year less than its last 28 days
  assert.equal(C.basis({studio: {subs: 5, h28: 10}}).hours, null);
  assert.deepEqual(C.basis({}).src, {subs: "none", subsPace: "none", hours: "none", hoursPace: "none"});
  assert.equal(C.basis({subs: 612, est, span: 40}).hours.n, 40);
});

test("worked example used on the page and in the README", () => {
  /* 612 subscribers gaining 56 in 28 days; 2,140 hours in the year, 420 of them in the last 28 days. */
  const b = C.basis({studio: {subs: 612, s28: 56, h365: 2140, h28: 420}});
  const next = C.outlook(T.next, b), now = C.outlook(T.now, b), fan = C.outlook(T.fan, b);
  assert.equal(next.status, "stalled");                  // 15 hours a day levels off at 5,475
  near(next.hours.settle, 5475);
  near(next.subs.days, 194);
  assert.equal(now.status, "onpace");                    // the old 4,000 is reachable at this pace, but not by 31 January
  near(now.hours.days, 1860 / (15 - 1720 / 337));
  assert.equal(C.beforeChange(now, 38), false);
  assert.equal(fan.status, "onpace");
  assert.equal(fan.subs.met, true);
});
