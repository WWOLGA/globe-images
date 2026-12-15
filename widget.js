// Photo Globe: NASA pictures of the Earth by day and by night, centered on you, cut live along the real edge of day and night.
// The pictures (Blue Marble and Black Marble, NASA, public domain) are made ahead for every 10° of longitude and 15° of tilt:
// 1 file per view, day on the left half, night on the right. They are hosted in the person's public GitHub repository.
// The globe has few parts (6, and 2 more for the stars), so that a picture for each minute of the next hour fits in the
// memory that iOS gives a widget, and the clock under it turns over on the minute.
const PICTURES = "https://raw.githubusercontent.com/WWOLGA/globe-images/main/";

const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    round: (icon, label, action, args, o = {}) => Button({ action, args }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };

const SPACE = "#000000", INK = "#FFFFFF", SOFT = "#FFFFFFB3", LIGHT = "#FFD970";
const { t, second, round, root } = system({ ground: SPACE, ink: INK, gray: SOFT, accent: LIGHT });
const R = Math.PI / 180, HORIZON = -0.833;

// The sun: the point on Earth where it stands overhead at a moment (accurate to about 0.1°).
function sunAt(ms) {
  const d = ms / 864e5 - 10957.5, g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 3.6e-7 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / R, dec = Math.asin(Math.sin(e) * Math.sin(L)) / R;
  return { lat: dec, lon: ((ra - (280.46061837 + 360.98564736629 * d)) % 360 + 540) % 360 - 180 };
}
const vec = (lon, lat) => [Math.cos(lat * R) * Math.cos(lon * R), Math.cos(lat * R) * Math.sin(lon * R), Math.sin(lat * R)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const elevation = (ms, lon, lat) => { const s = sunAt(ms); return Math.asin(dot(vec(lon, lat), vec(s.lon, s.lat))) / R; };
// The next moment the sun crosses the horizon going up (sunrise) or down (sunset), within some hours.
function cross(from, lon, lat, up, hours) {
  let prev = elevation(from, lon, lat) > HORIZON;
  for (let at = from + 3e5; at <= from + hours * 36e5; at += 3e5) {
    const now = elevation(at, lon, lat) > HORIZON;
    if (now !== prev) { if (now !== up) { prev = now; continue; } let lo = at - 3e5, hi = at; for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if ((elevation(mid, lon, lat) > HORIZON) === up) hi = mid; else lo = mid; } return hi; }
    prev = now;
  }
  return null;
}

// The view: the picture made for the nearest 10° of your longitude and 15° of tilt (your latitude less 12°, so that you sit a
// little above the middle). Before a location: an even view. The file names hold only these rounded numbers.
function viewOf(st) {
  if (st.lat == null) return { lon: 0, lat: 15 };
  return { lon: ((Math.round(st.lon / 10) * 10) % 360 + 540) % 360 - 180, lat: Math.max(-60, Math.min(60, Math.round((st.lat - 12) / 15) * 15)) };
}
const pictureOf = view => PICTURES + "g" + view.lat + "_" + view.lon + ".jpg";
// A place in that view: x right, y up, z toward you, in globe radii.
function inView(view, lon, lat) {
  const l = (lon - view.lon) * R, p = lat * R, s0 = Math.sin(view.lat * R), c0 = Math.cos(view.lat * R), cp = Math.cos(p);
  return [cp * Math.sin(l), c0 * Math.sin(p) - s0 * cp * Math.cos(l), s0 * Math.sin(p) + c0 * cp * Math.cos(l)];
}

// The cut. The edge of night is a great circle on the Earth: in the picture half an ellipse that meets the rim at 2 points.
// One circle stands in for it (within about 2 pt on a 100 pt globe): through the vertex of the ellipse, its centre as for the
// circle through the vertex and the 2 ends, its radius larger by half its largest error. Inside it lies the other picture.
// The dusk is a radial ramp of dark about the same centre: darkest at the cut, gone 12° of sun height into the day side.
// Lengths are in globe radii from the middle, y down. When the sun is on your side of the globe, the day is inside the circle
// and the dusk lies over the cut, darkest a little past its edge (iOS smooths that edge, and there half day, half night shows:
// dark clipped with it would cover it less, a light seam). Else the day is the base, and the dusk lies under the night circle.
const DUSK_DEG = 12, DUSK_FLOOR = 0.06, DUSK_INK = "#02050C", MOST_STOPS = 128, MOST_RHO = 12.5;
const between = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function plan(sv) {
  const n = Math.hypot(sv[0], sv[1]), front = sv[2] > 0;
  if (n < 1e-3) return { base: front ? "day" : "night" };
  const sg = [sv[0] / n, -sv[1] / n], b = Math.abs(sv[2]);
  let k = (1 - b * b) / (2 * b), rho = k + b, worst = 0;
  if (rho > MOST_RHO) { rho = MOST_RHO; k = rho - b; }
  for (let i = 1; i < 45; i++) { const a = i * 4 * R, x = Math.cos(a), y = -b * Math.sin(a); worst = Math.max(worst, Math.abs(Math.hypot(x, y - k) - rho)); }
  rho += worst / 2;
  const side = front ? 1 : -1, c = [side * k * sg[0], side * k * sg[1]], ramp = Math.max(0.01, DUSK_DEG * R * n);
  const dark = d => { const e = between(d / ramp, 0, 1); return (1 - DUSK_FLOOR) * (1 - e * e * (3 - 2 * e)); };
  // Stops evenly spaced from the centre out: about 8 over the ramp, 24 to MOST_STOPS in all. Over the cut, the edge falls on a
  // stop, the next stop is as dark, and the last one is clear: the dark ends 1 to 2 stops past the edge, on the night.
  const count = Math.max(24, Math.min(MOST_STOPS, Math.ceil((rho + ramp) / (ramp / 8)) + 1)), end = front ? rho * (count - 1) / (count - 3) : rho + ramp;
  const stops = Array.from({ length: count }, (_, i) => { const r = end * i / (count - 1); return front ? (i < count - 1 ? dark(Math.max(0, rho - r)) : 0) : dark(r - rho); });
  return { base: front ? "night" : "day", cut: { img: front ? "day" : "night", c, rho }, dusk: { radius: end, stops, over: front } };
}

const r2 = v => Math.round(v * 100) / 100;
const alpha = a => Math.round(between(a, 0, 1) * 255).toString(16).padStart(2, "0").toUpperCase();
// A frame of exactly w x h that the picture inside may pass: the clips cut it (min and max, so it does not grow with the content).
const size = (w, h) => ({ minWidth: w, maxWidth: w, minHeight: h, maxHeight: h });
// One half of the picture (day or night), D x D at the middle of the globe: the image is 2D wide and slides left or right.
// Inside the cut circle, whose middle is moved by c, it moves back by c.
const picture = (url, D, which, c) => Image(url, { mode: "fill", media: true, width: 2 * D, height: D, offset: { x: r2((which === "day" ? D / 2 : -D / 2) - c[0]), y: r2(-c[1]) }, label: "Satellite picture of the Earth" });
// The stars behind the Earth, as a weather satellite sees them (6.6 Earth radii out, above the middle of the view): the bit
// of sky on the far side of the Earth from it, which turns with the clock. The Earth hides the middle; the rest shows around
// the globe, inside `box` (x right, y down, in points from the middle of the globe; less a `hole` for the line of text).
const SEEN_FROM = 6.62, TAN_EARTH = Math.tan(Math.asin(1 / SEEN_FROM)), B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
let CATALOG = null;
function catalog() {
  if (CATALOG) return CATALOG;
  const at = {}, n = SKY.length / 6, out = new Float64Array(n * 4);
  for (let i = 0; i < 64; i++) at[B64[i]] = i;
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = 5; k >= 0; k--) v = v * 64 + at[SKY[i * 6 + k]];
    const m = v % 71, q = Math.floor(v / 71), de = ((q % 18001) / 100 - 90) * R, ra = Math.floor(q / 18001) / 100 * R;
    out[i * 4] = Math.cos(de) * Math.cos(ra); out[i * 4 + 1] = Math.cos(de) * Math.sin(ra); out[i * 4 + 2] = Math.sin(de); out[i * 4 + 3] = m / 10 - 1.5;
  }
  return CATALOG = out;
}
function stars(ctx, view, D, box) {
  const sky = catalog(), BLOCK = 12e5, block = Math.floor(ctx.now / BLOCK), f = D / 2 / TAN_EARTH;
  // where each star stands at a moment: [x, y] in points from the middle of the globe, or null when it is not behind it
  const at = ms => {
    const gmst = (280.46061837 + 360.98564736629 * (ms / 864e5 - 10957.5)) % 360, l0 = (view.lon + gmst) * R, p0 = view.lat * R;
    const cl = Math.cos(l0), sl = Math.sin(l0), cp = Math.cos(p0), sp = Math.sin(p0);
    return i => { const z = sky[i] * cp * cl + sky[i + 1] * cp * sl + sky[i + 2] * sp; return z > -0.8 ? null : [f * (sky[i + 1] * cl - sky[i] * sl) / -z, f * (sky[i + 2] * cp - sp * (sky[i] * cl + sky[i + 1] * sl)) / z]; };
  };
  const inBox = ([X, Y], m) => X > box.left - m && X < box.right + m && Y > box.top - m && Y < box.bottom + m;
  const shows = q => q && inBox(q, 0) && Math.hypot(q[0], q[1]) > D / 2 + 1 && !(box.hole && Math.abs(q[0]) < box.hole.half && Math.abs(q[1] - box.hole.y) < box.hole.high);
  // The stars of this 20 minutes: the 44 brightest (28 in large) that come into view in it (from its middle the sky turns 2.5° each way).
  // Every minute of it draws the same dots in the same order, so that iOS slides each dot as the sky turns; a star out of
  // view has no size. Every 20 minutes the set changes, and the id makes iOS fade to it.
  const middle = at((block + 0.5) * BLOCK), m = f * Math.tan(2.75 * R), set = [];
  for (let i = 0; i < sky.length; i += 4) { const q = middle(i); if (q && inBox(q, m) && Math.hypot(q[0], q[1]) > D / 2 - m) set.push([i, sky[i + 3]]); }
  const now = at(ctx.now), d = [];
  for (const [i, mag] of set.sort((a, b) => a[1] - b[1]).slice(0, box.most ?? 44).sort((a, b) => a[0] - b[0])) {
    const q = now(i) ?? middle(i), r = shows(now(i)) ? between(1.25 - 0.16 * mag, 0.35, 1.5) / D : 0, u = +(0.5 + q[0] / D).toFixed(3), v = +(0.5 + q[1] / D).toFixed(3);
    d.push(["M", +(u + r).toFixed(4), v], ["A", u, v, +r.toFixed(4), 0, 360]);
  }
  return d.length ? Path({ d, fill: { color: INK, opacity: 0.8 }, width: D, height: D, id: "sky" + block.toString(36), transition: "opacity" }) : null;
}
// A thin ring of air just inside the rim, lit where the sun is and fading out on the night side: 1 Path, its color going round.
function ring(sv, D) {
  const r = +(0.5 - 0.5 / D).toFixed(4), colors = Array.from({ length: 37 }, (_, i) => {
    const a = i * 10 * R, lit = sv[0] * Math.cos(a) - sv[1] * Math.sin(a);
    return "#9CCBFF" + alpha(0.4 * between((lit + 0.15) / 0.4, 0, 1));
  });
  return Path({ d: [["M", 0.5 + r, 0.5], ["A", 0.5, 0.5, r, 0, 360]], stroke: { angular: colors }, lineWidth: 1, width: D, height: D });
}
function globe(ctx, D, starArea) {
  const st = ctx.state, view = viewOf(st), url = pictureOf(view), s = sunAt(ctx.now), sv = inView(view, s.lon, s.lat), p = plan(sv), half = D / 2;
  const up = st.lat != null ? elevation(ctx.now, st.lon, st.lat) > HORIZON : null, label = up === null ? "Globe of day and night" : up ? "Globe, daytime here" : "Globe, nighttime here";
  let inner = [];
  if (p.cut) {
    const c = [r2(p.cut.c[0] * half), r2(p.cut.c[1] * half)], side = r2(2 * p.cut.rho * half);
    const shade = { radial: p.dusk.stops.map(a => DUSK_INK + alpha(a)), radius: r2(p.dusk.radius * half) };
    const cut = ZStack({ ...size(side, side), clip: "circle", offset: { x: c[0], y: c[1] } }, picture(url, D, p.cut.img, c));
    const span = r2(2 * (Math.hypot(...p.cut.c) + 1) * half), dusk = Rectangle({ fill: shade, ...size(span, span), offset: { x: c[0], y: c[1] } });
    inner = p.dusk.over ? [cut, dusk] : [dusk, cut];
  }
  const ball = ZStack({ ...size(D, D), clip: "circle", ...(starArea ? {} : { label }) }, picture(url, D, p.base, [0, 0]), inner, ring(sv, D));
  return starArea ? ZStack({ width: D, height: D, label }, stars(ctx, view, D, starArea), ball) : ball;
}

// The short name of the time zone, as "PT"; "PST" where the generic name is not known.
function zone(ctx) {
  for (const timeZoneName of ["shortGeneric", "short"]) {
    try { const z = formatOf(ctx.locale, { timeZone: ctx.timeZone, timeZoneName }).formatToParts(new Date(ctx.now)).find(p => p.type === "timeZoneName"); if (z) return z.value; } catch (e) {}
  }
  return "";
}
const clock = (ctx, ms) => formatOf(ctx.locale, { hour: "numeric", minute: "2-digit", hourCycle: ctx.units.hours === 12 ? "h12" : "h23", timeZone: ctx.timeZone }).format(new Date(ms));
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
// Today's sunrise and sunset where you are, as 1 line.
function riseSet(ctx) {
  const st = ctx.state, p = {};
  if (st.lat == null) return "Waiting for location";
  for (const { type, value } of formatOf("en-US", { timeZone: ctx.timeZone, hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(new Date(ctx.now))) p[type] = +value;
  const m = ctx.now - ((p.hour % 24) * 3600 + p.minute * 60 + p.second) * 1000 - (ctx.now % 1000);
  const rise = cross(m, st.lon, st.lat, true, 24), set = cross(m, st.lon, st.lat, false, 24);
  return (rise ? "Sunrise " + clock(ctx, rise) : "No sunrise today") + " · " + (set ? "Sunset " + clock(ctx, set) : "No sunset today");
}
// Your place, day or night there, and (withNext) the next sunrise or sunset: 1 stack of 2 or 3 lines.
function info(ctx, font, withNext, o = {}) {
  const st = ctx.state, box = { align: "leading", spacing: 2, ...LEFT, ...o };
  if (st.lat == null) return VStack(box, second("Your place"), t("—", font, "bold"), withNext ? second("Waiting for location") : null);
  const el = elevation(ctx.now, st.lon, st.lat), up = el > HORIZON, next = withNext ? cross(ctx.now, st.lon, st.lat, !up, 48) : null;
  return VStack(box, second(st.place || "Your place", 15, { privacy: true, minScale: 0.87 }), t(up ? "Daylight" : el > -6 ? "Twilight" : "Night", font, "bold", { accentable: true, contentTransition: "interpolate", minScale: 0.75 }),
    withNext ? second(next ? (up ? "Sunset " : "Sunrise ") + clock(ctx, next) : up ? "Sun up all day" : "Sun down all day") : null);
}

widget = {
  layout: 2,
  initialState: { lat: null, lon: null, place: "", at: 0, stale: false },
  refreshMinutes: 15,
  async load(ctx) {
    let here;
    try { here = await location.current({ maxAge: 900, place: true }); } catch (e) { if (ctx.state.lat == null) throw e; ctx.state.lat = null; ctx.state.lon = null; ctx.state.place = ""; return; }
    ctx.state.lat = Math.round(here.latitude * 10) / 10; ctx.state.lon = Math.round(here.longitude * 10) / 10;
    ctx.state.place = here.place?.city ?? here.place?.name ?? ""; ctx.state.at = ctx.now; ctx.state.stale = false;
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  leftOut: { small: ["refresh"], large: ["refresh"], extraLarge: ["refresh"] },
  // A picture for each minute of the next hour, so that the clock turns over on the minute and the edge of night moves.
  // After that hour, small shows the date alone, so that a late reload never shows a wrong time.
  timeline(ctx) {
    const next = Math.ceil((ctx.now + 1000) / 6e4) * 6e4, ahead = Array.from({ length: 59 }, (_, i) => ({ at: next + i * 6e4, state: { stale: false } }));
    return [...ahead, { at: next + 59 * 6e4, state: { stale: ctx.family === "small" } }];
  },
  extraWide: ctx => widget.render(ctx),
  render(ctx) {
    const f = ctx.family, W = ctx.width - 40, H = ctx.height - 40, again = round("arrow-clockwise", "Refresh", "refresh", {});
    // Small, as the Weather moon: a 100 pt globe on top, under it 1 line with the date, the time and the time zone. The line has
    // no box: stars show behind it, and a soft dark halo round the letters keeps a star from reading as a dot between words.
    if (f === "small") {
      const day = formatOf(ctx.locale, { month: "short", day: "numeric", timeZone: ctx.timeZone }).format(new Date(ctx.now));
      const line = ctx.state.stale ? day : (day + " " + clock(ctx, ctx.now) + " " + zone(ctx)).trim(), font = ctx.units.hours === 12 ? 13 : 15;
      // stars over all of the widget, round the line of text too, but not on the strip of its letters (about 18 pt high, its
      // middle some 66 pt under the globe's middle, with a margin; the globe's middle is 20 + 50 pt from the top)
      const sky = { left: 3 - ctx.width / 2, right: ctx.width / 2 - 3, top: -67, bottom: ctx.height - 73, hole: { half: line.length * font * 0.31 + 3, y: 66, high: 14 } };
      return VStack({ ...root, padding: { top: 0, leading: 4, trailing: 4, bottom: 1 }, spacing: 0 }, globe(ctx, 100, sky), Spacer({ minLength: 3 }),
        t(line, font, "semibold", { minScale: 0.85, shadow: { color: "#000000", radius: 3, x: 0, y: 0 } }));
    }
    // The other sizes: the globe and a few words, 13 parts at most, as a picture for each minute allows.
    if (f === "medium" || f === "extraWide")
      return HStack({ ...root, spacing: f === "medium" ? 16 : 32, align: "top" }, globe(ctx, f === "medium" ? H : Math.min((W - 32) / 2, H), null), info(ctx, f === "medium" ? 28 : 34, true, { maxHeight: "infinity" }), again);
    // Large: the place and the hour of the day on top, the globe, and today's sunrise and sunset under it.
    // (The refresh button is left out here: a picture for each minute leaves room for 13 parts, and load() runs every 15 minutes.)
    const D = Math.min(W, H - 103), beside = { left: 3 - ctx.width / 2, right: ctx.width / 2 - 3, top: -D / 2 - 4, bottom: D / 2 + 4, most: 28 };
    return VStack({ ...root, spacing: 12 }, info(ctx, 34, false), globe(ctx, D, beside), second(riseSet(ctx), 15, { minScale: 0.85 }));
  },
};

// The Yale Bright Star Catalog, 5th revised edition (Hoffleit & Warren, 1991): its 2,887 stars to magnitude 5.5, their places
// moved from J2000 to the equinox of 2027.0. 6 letters a star: right ascension and declination in 0.01°, magnitude in 0.1.
const SKY = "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";
