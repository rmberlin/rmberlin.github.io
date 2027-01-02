// Small helpers for the gig lists. Runs only in your browser and sends nothing anywhere:
// the page's Content-Security-Policy allows no network requests from scripts at all.
// Without JavaScript the lists work as before; search and filters stay hidden.

// Berlin time as text, "2026-10-30 21:00", so it compares directly with a gig's date and time.
const berlin = (ms) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }).format(ms);
const now = berlin(Date.now());
const today = now.slice(0, 10);

// Days that are over go. The list is rebuilt once a night (sometimes late), and until 6:00 last night still counts.
const keepFrom = berlin(Date.now() - 6 * 36e5).slice(0, 10);
for (const d of document.querySelectorAll('[data-day]')) if (d.id.slice(2) < keepFrom) d.remove();
for (const p of document.querySelectorAll('[data-period]')) if (!p.querySelector('[data-day]')) p.remove();
for (const d of document.querySelectorAll('[data-strip-day]')) if (d.dataset.stripDay < keepFrom) d.remove();

// Merkliste: gigs pinned with the star, as { gig id: its date } in this browser's localStorage. Nothing else is
// kept, nothing is sent. A gig that is over drops off by its date; one gone from the site, on the Merkliste page.
const PINS = 'rmb-pins';
const readPins = () => {
  try {
    const pins = JSON.parse(localStorage.getItem(PINS)) ?? {};
    for (const [id, date] of Object.entries(pins)) if (date < keepFrom) delete pins[id];
    return pins;
  } catch {
    return {}; // storage blocked (some private modes) or unreadable: nothing pinned
  }
};
const writePins = (pins) => {
  try {
    if (Object.keys(pins).length) localStorage.setItem(PINS, JSON.stringify(pins));
    else localStorage.removeItem(PINS);
  } catch {}
};
let pins = readPins();
// A gig in a list (<li>), or the one a gig's own page is about (<article data-gig-title>)
const gigOf = (el) => el.closest('[data-date][id^="g-"]');
const gigTitle = (g) => g.dataset.gigTitle ?? g.querySelector('a').textContent;
const gigPage = (g) => ('gigTitle' in g.dataset ? `${location.origin}${location.pathname}` : g.querySelector('a').href);
const dropEmpty = () => {
  for (const d of document.querySelectorAll('[data-pins-page] [data-day]')) if (!d.querySelector('li[data-date]')) d.remove();
  for (const p of document.querySelectorAll('[data-pins-page] [data-period]')) if (!p.querySelector('[data-day]')) p.remove();
  const page = document.querySelector('[data-pins-page]');
  if (page) page.querySelector('[data-pins-empty]').hidden = !!page.querySelector('li[data-date]');
};
const showPins = () => {
  for (const b of document.querySelectorAll('[data-pin]')) b.setAttribute('aria-pressed', String(gigOf(b).id.slice(2) in pins));
  const n = Object.keys(pins).length;
  for (const c of document.querySelectorAll('[data-pin-count]')) Object.assign(c, { hidden: !n, textContent: n });
};
const pinsPage = document.querySelector('[data-pins-page]');
if (pinsPage) {
  const onPage = new Set();
  for (const g of pinsPage.querySelectorAll('li[data-date]')) {
    if (g.id.slice(2) in pins) onPage.add(g.id.slice(2));
    else g.remove();
  }
  for (const id of Object.keys(pins)) if (!onPage.has(id)) delete pins[id];
  writePins(pins);
  dropEmpty();
}
showPins();
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-pin]');
  if (!button) return;
  const gig = gigOf(button);
  const id = gig.id.slice(2);
  pins = readPins(); // another tab may have changed it
  if (id in pins) delete pins[id];
  else pins[id] = gig.dataset.date;
  writePins(pins);
  showPins();
  if (pinsPage && !(id in pins)) {
    gig.remove();
    dropEmpty();
  }
});
// Pinned or unpinned in another tab: the stars and the count follow
addEventListener('storage', (e) => {
  if (e.key !== PINS && e.key !== null) return;
  pins = readPins();
  showPins();
});

// "Heute", "Morgen", "Diese Woche", ... are written in at build time. When the nightly build is late or fails, they
// are as of an older day: sort the days into the parts they belong to today, the same way as periodOf() in
// src/lib/gigs.ts. Until 6:00 last night's gigs (kept above) count as today too. Nothing moves when the build is current.
const slug = (s) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replaceAll(' ', '-');
let todayLabel;
for (const list of document.querySelectorAll('[data-periods]')) {
  const l = JSON.parse(list.dataset.periods);
  todayLabel = l.today;
  const dayNo = (d) => Date.parse(`${d}T12:00:00Z`) / 864e5;
  const restOfWeek = 6 - ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7); // days until Sunday
  const periodOf = (date) => {
    const ahead = dayNo(date) - dayNo(today);
    if (ahead <= 0) return l.today;
    if (ahead === 1) return l.tomorrow;
    if (ahead <= restOfWeek) return l.thisWeek;
    if (ahead <= restOfWeek + 7) return l.nextWeek;
    return new Date(`${date}T12:00:00Z`).toLocaleDateString(l.locale, { month: 'long', year: 'numeric' });
  };
  const days = [...list.querySelectorAll('[data-day]')];
  const label = (d) => d.closest('[data-period]').querySelector('h2').textContent;
  if (days.every((d) => label(d) === periodOf(d.id.slice(2)))) continue;
  const parts = new Map(); // label -> its days, in order
  for (const d of days) {
    const p = periodOf(d.id.slice(2));
    parts.set(p, [...(parts.get(p) ?? []), d]);
  }
  const old = [...list.querySelectorAll('[data-period]')];
  const at = old[0];
  for (const [p, ds] of parts) {
    const folded = l.collapse && p !== l.today && p !== l.tomorrow; // as in GigList.tsx
    const part = document.createElement(folded ? 'details' : 'section');
    part.className = l.cls.period;
    part.id = `p-${slug(p)}`;
    part.dataset.period = '';
    const title = document.createElement(folded ? 'summary' : 'div');
    title.className = l.cls.title;
    title.append(Object.assign(document.createElement('h2'), { textContent: p }));
    if (folded) {
      part.dataset.folded = '';
      if (p === l.thisWeek || p === l.nextWeek) part.dataset.wideOpen = '';
      const n = ds.reduce((sum, d) => sum + d.querySelectorAll('li[data-date]').length, 0);
      title.append(Object.assign(document.createElement('span'), { className: l.cls.count, textContent: n === 1 ? l.gig : l.gigs.replace('#', n) }));
    }
    part.append(title, ...ds);
    at.before(part);
  }
  for (const p of old) p.remove();
}
// The week strip: "Heute" on today's tile, the others with their weekday (in data-weekday). The date stays.
if (todayLabel) for (const tile of document.querySelectorAll('[data-strip-day]')) {
  const isToday = tile.dataset.stripDay === today;
  if (isToday === tile.classList.contains('week-today')) continue;
  tile.classList.toggle('week-today', isToday);
  tile.querySelector('.week-day').textContent = isToday ? todayLabel : tile.dataset.weekday;
}

// Busy days: a gig's star, calendar and share icons wait behind "···". A tap on it, or anywhere on the gig that
// isn't a link, shows them (and a second tap on the gig hides them again).
document.addEventListener('click', (e) => {
  const gig = e.target.closest('[data-busy] li[data-date]');
  if (!gig) return;
  const more = e.target.closest('[data-more]');
  if (!more && e.target.closest('a, button')) return;
  const open = more || !('actions' in gig.dataset);
  if (open) gig.dataset.actions = ''; else delete gig.dataset.actions;
  gig.querySelector('[data-more]').setAttribute('aria-expanded', String(open));
  if (more) gig.querySelector('[data-pin]')?.focus(); // keyboard: on to the icons it just showed
});

// The "Heute Abend" poster (already trimmed by its own inline script, see src/lib/inline.ts): hidden while searching
const poster = document.querySelector('[data-tonight]');

// Gigs that started already were sorted to the top of their day ("Früher heute", "Läuft gerade") while the page
// was drawn: GROUP_DAY in src/lib/inline.ts, right after each of the first days. Here only what searching needs.
// A label ("Abends · 20 bis 23 Uhr", "Läuft gerade") only while one of its gigs is left, up to the next label.
const hideEmptySlots = () => {
  for (const s of document.querySelectorAll('[data-slot]')) {
    let next = s.nextElementSibling;
    while (next && !('slot' in next.dataset) && next.hidden) next = next.nextElementSibling;
    s.hidden = !next || 'slot' in next.dataset;
  }
};
// "Früher heute" opens while a search or filter is on
const earlierLists = [...document.querySelectorAll('[data-day] > ul:has(> [data-earlier])')];
const syncEarlier = (active) => { for (const l of earlierLists) l.toggleAttribute('data-searching', !!active); };

// "Als App installieren" in the footer, only where it works and never inside the installed app. Android and other
// Chromium browsers offer their install dialog (beforeinstallprompt); iPhones and iPads have no such dialog, so the
// button shows how to do it via Share. Elsewhere (desktop Firefox and the like) it stays hidden.
const install = document.querySelector('[data-install]');
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (install && !installed) {
  const button = install.querySelector('button');
  const help = install.querySelector('p');
  let offer; // the browser's install dialog, kept for the tap
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e;
    install.hidden = false;
  });
  addEventListener('appinstalled', () => { install.hidden = true; });
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (apple) install.hidden = false;
  button.addEventListener('click', async () => {
    if (offer) {
      offer.prompt();
      if ((await offer.userChoice).outcome === 'accepted') install.hidden = true;
      offer = undefined;
    } else {
      help.hidden = !help.hidden;
      button.setAttribute('aria-expanded', String(!help.hidden));
    }
  });
}

// The way to a place in the phone's own maps app (it finds your position itself; we pass on nothing but the venue):
// Apple Maps on iPhone, iPad and Mac (by public transport), the geo: link on Android (opens whichever maps app you
// use). place: "52.499,13.418" or an address. Anywhere else: undefined, the caller's OpenStreetMap link stays.
const mapsApp = (place, name) => {
  if (/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)) return `https://maps.apple.com/?daddr=${encodeURI(place)}&q=${encodeURIComponent(name)}&dirflg=r`;
  if (/Android/.test(navigator.userAgent)) return `geo:0,0?q=${encodeURI(place)}(${encodeURIComponent(name)})`;
};
for (const a of document.querySelectorAll('[data-maps]')) a.href = mapsApp(a.dataset.maps, a.dataset.mapsName) ?? a.href;

// "Back to top" floats in once you are more than a screen and a half down the list
const up = document.querySelector('.to-top');
if (up) {
  const toggle = () => { up.hidden = scrollY < innerHeight * 1.5; };
  addEventListener('scroll', toggle, { passive: true });
  toggle();
}

// A shared link to one gig (#g-<id>): open its month if folded, mark it and bring it into view.
const shared = location.hash.startsWith('#g-') && document.getElementById(location.hash.slice(1));
if (shared) {
  const month = shared.closest('details');
  if (month) month.open = true;
  shared.dataset.picked = '';
  shared.scrollIntoView(); // the browser jumps there too; scroll-margin-top keeps it below the pinned bars
}

// "Diese Woche" and "Nächste Woche" are folded like the months while the page is one column (phones, tablets, narrow
// windows: some twenty screens of gigs; today and tomorrow stay open); with the rail beside the list (64rem, see
// global.css) they open.
if (matchMedia('(min-width: 64rem)').matches) for (const p of document.querySelectorAll('[data-wide-open]')) p.open = true;
// A jump to a day inside a folded part (a tile of the week strip, an address with #d-…) opens that part first:
// not every browser opens a closed <details> for a link into it. The click comes before the browser's jump.
const unfold = (id) => {
  const target = document.getElementById(id);
  const fold = target?.closest('details[data-period]');
  if (fold && fold !== target) fold.open = true;
};
if (location.hash.startsWith('#d-')) {
  unfold(location.hash.slice(1));
  document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#d-"]');
  if (link) unfold(link.getAttribute('href').slice(1));
});

// "Adresse kopieren" on the contact page: the mail button does nothing where no mail app is set up (webmail).
document.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-copy]');
  if (!button) return;
  await navigator.clipboard?.writeText(button.dataset.copy);
  const text = button.textContent;
  button.textContent = button.dataset.copiedText;
  setTimeout(() => { button.textContent = text; }, 2000);
});

// The share button beside the calendar icon: the phone's own share sheet, or the link copied where there is
// none (most desktop browsers). The link leads to the gig's own page. Nothing is sent from here.
const copiedLabel = document.querySelector('[data-copied-label]')?.dataset.copiedLabel;
document.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-share]');
  if (!button) return;
  const g = gigOf(button);
  const title = gigTitle(g);
  const day = new Date(`${g.dataset.date}T12:00:00Z`)
    .toLocaleDateString(document.documentElement.lang, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
  const text = [day, g.dataset.time, g.querySelector('[data-where]').firstElementChild.textContent].filter(Boolean).join(' · ');
  const url = gigPage(g);
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // closed without sharing: nothing to do
      // the share sheet refused (some in-app browsers): copy the link instead
    }
  }
  await navigator.clipboard?.writeText(`${title}\n${text}\n${url}`);
  const label = button.getAttribute('aria-label');
  button.dataset.copied = '';
  button.setAttribute('aria-label', copiedLabel);
  button.title = copiedLabel;
  setTimeout(() => {
    delete button.dataset.copied;
    button.setAttribute('aria-label', label);
    button.title = label.split(':')[0];
  }, 2000);
});

// The calendar icon: a small sheet to pick how, because a downloaded file alone leaves many people stuck. Google's
// page gets the gig through the link, only when you tap it; the file works everywhere else. Without JavaScript the
// icon is a plain link to the file.
const sheet = document.querySelector('[data-calendar-sheet]');
if (sheet?.showModal) {
  const google = sheet.querySelector('[data-calendar-google]');
  const file = sheet.querySelector('[data-calendar-file]');
  // iPhones and iPads open the file straight in their calendar, so there it comes first
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) google.before(file);
  const stamp = (ms) => new Date(ms).toISOString().slice(0, 16).replace(/[-:]/g, '');
  // "20261104T2000" + "00": Berlin wall-clock time (ctz says so), three hours long as in the file; no time: all day
  const googleDates = ({ date, time }) => {
    const start = Date.parse(`${date}T${time ?? '00:00'}:00Z`);
    if (!time) return `${stamp(start).slice(0, 8)}/${stamp(start + 864e5).slice(0, 8)}`;
    return `${stamp(start)}00/${stamp(start + 3 * 36e5)}00`;
  };
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-calendar]');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const g = gigOf(link);
    sheet.querySelector('[data-calendar-title]').textContent = gigTitle(g);
    google.href = `https://calendar.google.com/calendar/render?${new URLSearchParams({
      action: 'TEMPLATE',
      text: gigTitle(g),
      dates: googleDates(g.dataset),
      ctz: 'Europe/Berlin',
      location: g.dataset.place,
      details: gigPage(g),
    })}`;
    file.href = link.href;
    sheet.showModal();
  });
  sheet.addEventListener('click', (e) => { // a tap on an option, on Cancel, or beside the sheet
    if (e.target === sheet || e.target.closest('a, button')) sheet.close();
  });
}

const input = document.getElementById('search');
if (input) {
  // Same rules as norm() in shared.ts: "Großstadt", "GROSSSTADT" and "grossstadt!" match.
  const norm = (s) =>
    s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const gigs = [...document.querySelectorAll('[data-search]')];
  const days = [...document.querySelectorAll('[data-day]')];
  const periods = [...document.querySelectorAll('[data-period]')];
  const count = document.getElementById('search-count'); // wording in the page's language: data-hits="# Treffer"
  const clear = document.getElementById('search-clear');
  const touch = matchMedia('(pointer: coarse)');
  // Phones: the filters fold away behind "Filter" (CSS), a tap opens them
  const toggle = document.getElementById('filter-toggle');
  const filterCount = toggle.querySelector('.filter-count');
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', open);
    input.closest('.tools').toggleAttribute('data-filters-open', open);
  });
  const kinds = [...document.querySelectorAll('input[name="kind"]')]; // Was: exactly one ("" = Alles)
  const onlys = [...document.querySelectorAll('input[name="only"]')]; // Nur: any combination
  const genreBoxes = [...document.querySelectorAll('input[name="genre"]')]; // genre chips: any of them
  const tests = {
    concert: (g) => g.dataset.kind === 'concert',
    party: (g) => g.dataset.kind === 'party',
    open: (g) => 'open' in g.dataset, // frei / Spende
    late: (g) => 'late' in g.dataset, // from 23:00
  };

  // "In der Nähe": the browser asks you before it gives your position, and it stays in this page; the distance
  // to each venue (coordinates in data-geo) is worked out right here. Nothing is stored or sent, nor put in the URL.
  // Which gigs count as near: the ones at a place inside the part of the map you are looking at (layout below).
  // Pan or zoom anywhere and the list follows; the map itself always shows all of today's gigs.
  let inView = () => true;
  const others = new Set(); // gigs that pass the search and every filter but this one
  let here; // [lat, lon], once you allowed it
  // Fast first, exact later: the first position the browser has, even an older one it kept (maximumAge), opens the
  // map at once; Wi-Fi / GPS fixes that follow in the next 30 s move you to where you are, without asking again.
  // One fresh fix alone could take 5–15 s indoors, and with no fix at all it only gave up after 15 s.
  let watching;
  const locate = (moved) => new Promise((ok, fail) => {
    if (!navigator.geolocation) return fail();
    let first = true;
    let best = Infinity; // accuracy in metres of the position we use
    const id = navigator.geolocation.watchPosition((p) => {
      const at = [p.coords.latitude, p.coords.longitude];
      if (first) { first = false; best = p.coords.accuracy; return ok(at); }
      if (p.coords.accuracy < best * 0.8) { best = p.coords.accuracy; moved(at); } // clearly better: use it
    }, (e) => { if (first) { navigator.geolocation.clearWatch(id); fail(e); } }, { maximumAge: 600000, timeout: 10000 });
    clearTimeout(watching);
    watching = setTimeout(() => navigator.geolocation.clearWatch(id), 30000);
  });
  const km = (g) => {
    if (!here || !g.dataset.geo) return Infinity; // venue without coordinates: never "near"
    const [lat, lon] = g.dataset.geo.split(',').map(Number);
    const rad = Math.PI / 180;
    const a = Math.sin(((lat - here[0]) * rad) / 2) ** 2 + Math.cos(here[0] * rad) * Math.cos(lat * rad) * Math.sin(((lon - here[1]) * rad) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(a)); // haversine; 12742 km = the Earth's diameter
  };
  tests.near = (g) => inView(g);
  const kmText = new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 1 });
  const dist = (k) => (k < 0.95 ? `${Math.max(50, Math.round(k * 20) * 50)} m` : `${kmText.format(k)} km`); // "350 m", "1,4 km"

  // Scrolls to a gig and marks it (a tap in the "Heute in deiner Nähe" list).
  const show = (g) => {
    const month = g.closest('details');
    if (month) month.open = true;
    document.querySelector('[data-picked]')?.removeAttribute('data-picked');
    g.dataset.picked = '';
    g.scrollIntoView({ block: 'center', behavior: 'smooth' });
    g.querySelector('a')?.focus({ preventScroll: true });
  };

  // The map under the filters (NearMap.tsx), about 3 km around you at first: all of today's gigs still to come as dots,
  // one per place, the five closest numbered and listed below it. Marks are sized in screen pixels at any zoom.
  const near = document.querySelector('.near');
  const svg = near?.querySelector('svg');
  const el = (name, attrs) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const titleOf = (g) => g.querySelector('a').textContent;
  const venueOf = (g) => g.querySelector('[data-where]').firstElementChild.textContent;
  const routeTo = (g) => {
    const [lat, lon] = g.dataset.geo.split(',');
    return mapsApp(g.dataset.geo, venueOf(g)) ?? `https://www.openstreetmap.org/directions?route=%3B${lat}%2C${lon}#map=16/${lat}/${lon}`;
  };
  const frame = near?.querySelector('.near-frame');
  const card = near?.querySelector('.near-card');
  // Map units: the basemap's own (berlin-map.json), set once from its bounding box
  let geo;
  const at = (latLon) => geo.at(latLon);
  const setup = () => {
    const [west, south, east, north] = svg.dataset.bbox.split(',').map(Number);
    const [w, h] = svg.dataset.size.split(',').map(Number);
    geo = {
      w, h,
      at: ([lat, lon]) => [((lon - west) / (east - west)) * w, ((north - lat) / (north - south)) * h],
      perKm: w / ((east - west) * 111.32 * Math.cos((52.5 * Math.PI) / 180)),
    };
  };

  // What the map shows: its middle and half its width, in map units (4:3, so the height is 1.5 × half).
  // Drag, pinch, the scroll wheel, a double tap and the + / − buttons change it; the gig list follows it.
  const view = { x: 0, y: 0, half: 1 };
  const limits = () => [0.6 * geo.perKm, geo.w * 0.55]; // closest: about 1,2 km across (the drawn map has no streets); farthest: all of Berlin
  const clamp = (v) => {
    const [lo, hi] = limits();
    return { x: Math.min(Math.max(v.x, 0), geo.w), y: Math.min(Math.max(v.y, 0), geo.h), half: Math.min(Math.max(v.half, lo), hi) };
  };
  let refilter; // the gig list follows the view a moment after you stop moving it
  let shown = ''; // the view the list was last filtered for
  const followView = () => {
    const { x, y, half } = view;
    inView = (g) => {
      if (!g.dataset.geo) return false;
      const [gx, gy] = at(g.dataset.geo.split(',').map(Number));
      return Math.abs(gx - x) <= half && Math.abs(gy - y) <= 0.75 * half;
    };
    const key = [x, y, half].map((n) => Math.round(n * 10)).join();
    if (key === shown) return;
    shown = key;
    clearTimeout(refilter);
    refilter = setTimeout(apply, 250);
  };
  const layout = () => {
    Object.assign(view, clamp(view));
    followView();
    const { x, y, half } = view;
    svg.setAttribute('viewBox', `${x - half} ${y - half * 0.75} ${2 * half} ${1.5 * half}`);
    const px = (2 * half) / (svg.clientWidth || 400); // map units per screen pixel: marks keep their size at any zoom
    svg.querySelector('.m-labels').setAttribute('font-size', 11 * px);
    // Zoomed out over half the city, the numbered pins shrink a little, so the ones close together don't pile up
    // (only the numbered pins, and never below 80 %: the small dots stay big enough to see and tap)
    const small = Math.min(1, Math.max(0.8, 4 / (half / geo.perKm)));
    for (const g of svg.querySelectorAll('[data-at]')) {
      g.setAttribute('transform', `translate(${g.dataset.at}) scale(${g.classList.contains('top') ? px * small : px})`);
    }
    const [lo, hi] = limits();
    near.querySelector('[data-view="in"]').disabled = half <= lo * 1.001;
    near.querySelector('[data-view="out"]').disabled = half >= hi * 0.999;
  };
  const fitted = () => {
    const [x, y] = at(here);
    return { x, y, half: 3.85 * geo.perKm }; // about 3 km around you, up and down
  };
  // Buttons, the radius and a double tap move the view smoothly (unless you asked for less motion)
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let gliding = 0;
  const glide = (to) => {
    const from = { ...view };
    const id = ++gliding;
    to = clamp(to);
    const t0 = performance.now();
    const step = (t) => {
      if (id !== gliding) return; // a newer glide, or your fingers, took over
      const k = still.matches ? 1 : Math.min(1, (t - t0) / 260);
      const e = 1 - (1 - k) ** 3;
      view.x = from.x + (to.x - from.x) * e;
      view.y = from.y + (to.y - from.y) * e;
      view.half = from.half * (to.half / from.half) ** e; // even on a log scale, as zooming feels
      layout();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  // Screen point -> map units
  const toMap = (cx, cy) => {
    const r = svg.getBoundingClientRect();
    return [view.x + ((cx - r.left) / r.width - 0.5) * 2 * view.half, view.y + ((cy - r.top) / r.height - 0.5) * 1.5 * view.half];
  };
  // Zoom by f, keeping the map point under (cx, cy) where it is
  const zoomed = (f, cx, cy) => {
    const [mx, my] = toMap(cx, cy);
    const [lo, hi] = limits();
    const half = Math.min(Math.max(view.half / f, lo), hi);
    const k = half / view.half;
    return { x: mx - (mx - view.x) * k, y: my - (my - view.y) * k, half };
  };

  // The card for a tapped place: its name, how far, its gigs today (tap one to jump to it) and the way there
  let places = new Map(); // "lat,lon" -> today's gigs there, closest first
  let picked;
  const pick = (place, move = true) => {
    const list = places.get(place);
    picked = list && place;
    for (const d of svg.querySelectorAll('.m-dot')) d.classList.toggle('picked', d.dataset.place === picked);
    svg.querySelector(`.m-dot[data-place="${picked}"]`)?.parentNode.append(svg.querySelector(`.m-dot[data-place="${picked}"]`)); // on top
    card.hidden = !list;
    if (!list) return;
    const g0 = list[0];
    const close = Object.assign(document.createElement('button'), { type: 'button', className: 'near-card-close', textContent: '×' });
    close.setAttribute('aria-label', card.dataset.close);
    close.addEventListener('click', () => pick());
    const head = document.createElement('p');
    head.className = 'near-card-head';
    head.append(
      Object.assign(document.createElement('strong'), { textContent: venueOf(g0) }),
      Object.assign(document.createElement('span'), { textContent: card.dataset.from.replace('#', dist(km(g0))) }), // "1,4 km von dir"
    );
    const gigList = document.createElement('ul');
    gigList.append(...list.map((g) => {
      const b = Object.assign(document.createElement('button'), { type: 'button' });
      b.append(Object.assign(document.createElement('time'), { textContent: g.dataset.time ?? '' }), Object.assign(document.createElement('span'), { textContent: titleOf(g) }));
      b.setAttribute('aria-label', `${card.dataset.toGig}: ${titleOf(g)}`);
      b.addEventListener('click', () => show(g));
      const li = document.createElement('li');
      li.append(b);
      return li;
    }));
    const route = Object.assign(document.createElement('a'), { className: 'route', href: routeTo(g0), rel: 'noreferrer', textContent: near.querySelector('.near-list').dataset.route });
    card.replaceChildren(close, head, gigList, route);
    if (!move) return;
    // The card covers the lower part of the map: bring the place up into the free part if it is under it
    const [px, py] = at(place.split(',').map(Number));
    const top = view.y - 0.75 * view.half;
    const below = (py - top) / (1.5 * view.half) > 0.42;
    const aside = Math.abs(px - view.x) > 0.85 * view.half;
    if (below || aside) glide({ x: aside ? px : view.x, y: below ? py + 0.33 * view.half : view.y, half: view.half });
  };

  let fittedTo = ''; // the position the view was last fitted to
  let touched = false; // you moved or zoomed the map yourself
  const drawMap = (on) => {
    if (!near) return;
    near.hidden = !on;
    if (!on) return;
    if (!geo) setup();
    const [cx, cy] = at(here);
    svg.querySelector('.m-you-at').dataset.at = `${cx} ${cy}`;
    // Every gig today still to come, wherever it is (search and the other filters still count); the five closest
    // of those in view get numbers and the list below the map.
    const todays = gigs
      .filter((g) => g.isConnected && others.has(g) && g.dataset.date === today && g.dataset.geo && !('started' in g.dataset))
      .sort((a, b) => km(a) - km(b));
    const top = todays.filter(inView).slice(0, 5);
    places = new Map();
    for (const g of todays) places.set(g.dataset.geo, [...(places.get(g.dataset.geo) ?? []), g]);
    // One mark per place, drawn in screen pixels (layout scales them): the five closest as numbered pins, the rest
    // as small dots; a place with more than one gig today shows a second mark behind. The invisible ring is the finger target.
    const dots = [...places].map(([place, list]) => {
      const n = list.map((g) => top.indexOf(g) + 1).find(Boolean);
      const dot = el('g', {
        class: n ? 'm-dot top' : 'm-dot', 'data-at': at(place.split(',').map(Number)).join(' '), 'data-place': place,
        tabindex: 0, role: 'button', 'aria-label': `${venueOf(list[0])}, ${dist(km(list[0]))}: ${list.map(titleOf).join(', ')}`,
      });
      dot.append(el('circle', { class: 'hit', r: 22 })); // 44 px finger target
      if (list.length > 1) dot.append(el('circle', { class: 'mark more', cx: 4, cy: -4, r: n ? 11 : 7.5 })); // a second one behind
      dot.append(el('circle', { class: 'mark', r: n ? 11 : 7.5 }));
      if (n) dot.append(Object.assign(el('text', { y: 0.5 }), { textContent: n }));
      dot.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(place); }
      });
      return dot;
    });
    svg.querySelector('.m-dots').replaceChildren(...dots.filter((d) => !d.classList.contains('top')), ...dots.filter((d) => d.classList.contains('top')).reverse());
    const key = `${here}`;
    if (key !== fittedTo) {
      const first = !fittedTo;
      fittedTo = key;
      if (first) Object.assign(view, fitted());
      else if (!touched) glide({ ...fitted(), half: view.half }); // a better fix: follow it, unless you moved the map
    }
    layout();
    pick(picked, false); // same place, fresh gigs; gone if it has none left
    const list = near.querySelector('.near-list');
    list.replaceChildren(...top.map((g) => {
      // Title, then "21:00 · Köpi" (how far: in the dot's card); a tap jumps to the gig. Beside it: the way there in your maps app.
      const button = Object.assign(document.createElement('button'), { type: 'button' });
      button.append(
        Object.assign(document.createElement('strong'), { textContent: titleOf(g) }),
        Object.assign(document.createElement('span'), { textContent: [g.dataset.time, venueOf(g)].filter(Boolean).join(' · ') }),
      );
      button.addEventListener('click', () => show(g));
      const route = Object.assign(document.createElement('a'), {
        className: 'route',
        href: routeTo(g),
        textContent: list.dataset.route,
        rel: 'noreferrer',
      });
      route.setAttribute('aria-label', list.dataset.routeLabel.replace('#', venueOf(g)));
      const li = document.createElement('li');
      li.append(button, route);
      return li;
    }));
    if (!top.length) list.replaceChildren(Object.assign(document.createElement('li'), { className: 'empty', textContent: list.dataset.empty }));
  };

  // Fingers and mouse on the map. One pointer drags it, two pinch (zoom around their middle and move with it).
  // A short tap on a dot opens its card, on the map closes it; two quick taps zoom in there.
  if (svg) {
    const pointers = new Map();
    let moved = 0;
    let lastTap = 0;
    const middle = (ps) => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
    const spread = (ps) => (ps.length < 2 ? 1 : Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]) || 1);
    svg.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || !geo) return;
      gliding++; // stop a glide under your finger
      touched = true;
      if (!pointers.size) moved = 0;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      svg.setPointerCapture(e.pointerId);
      svg.classList.add('grabbing');
    });
    svg.addEventListener('pointermove', (e) => {
      const old = pointers.get(e.pointerId);
      if (!old) return;
      const before = [...pointers.values()];
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      const after = [...pointers.values()];
      moved += Math.hypot(e.clientX - old[0], e.clientY - old[1]);
      const [ax, ay] = middle(before);
      const [bx, by] = middle(after);
      const perPx = (2 * view.half) / svg.getBoundingClientRect().width;
      view.x -= (bx - ax) * perPx;
      view.y -= (by - ay) * perPx;
      if (pointers.size > 1) Object.assign(view, zoomed(spread(after) / spread(before), bx, by));
      layout();
    });
    const up = (e) => {
      if (!pointers.delete(e.pointerId) || pointers.size) return;
      svg.classList.remove('grabbing');
      if (e.type !== 'pointerup' || moved > 8) return; // that was a drag
      const dot = document.elementFromPoint(e.clientX, e.clientY)?.closest('.m-dot');
      if (dot) { lastTap = 0; return pick(dot.dataset.place); }
      const now = e.timeStamp;
      if (now - lastTap < 350) { lastTap = 0; return glide(zoomed(2, e.clientX, e.clientY)); }
      lastTap = now;
      if (picked) pick();
    };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', (e) => {
      if (!geo || near.hidden) return;
      e.preventDefault();
      gliding++;
      touched = true;
      const step = e.deltaMode ? e.deltaY * 33 : e.deltaY; // lines -> pixels
      Object.assign(view, zoomed(Math.exp(-step * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX, e.clientY)); // ctrl: a trackpad pinch
      layout();
    }, { passive: false });
    new ResizeObserver(() => { if (geo && !near.hidden) layout(); }).observe(svg); // marks keep their pixel size
    for (const b of near.querySelectorAll('[data-view]')) {
      b.addEventListener('click', () => {
        if (b.dataset.view === 'me') { touched = false; return glide({ ...fitted(), half: view.half }); } // same zoom; follows you again
        touched = true;
        glide({ ...view, half: view.half * (b.dataset.view === 'in' ? 0.5 : 2) });
      });
    }
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && picked) pick(); });
  }
  const folded = periods.filter((p) => 'folded' in p.dataset);
  for (const p of folded) {
    p.addEventListener('toggle', () => {
      if (!p.open && 'auto' in p.dataset) { delete p.dataset.auto; p.dataset.shut = ''; } // closed by hand
    });
  }

  const apply = () => {
    const words = norm(input.value).split(' ').filter(Boolean); // every word must match: "punk schokoladen"
    const filters = [...kinds, ...onlys].filter((i) => i.checked && i.value).map((i) => i.value); // "concert", "open", ...
    const picked = genreBoxes.filter((i) => i.checked).map((i) => i.value); // "Punk", "Rock": a gig with any of them
    const genreOk = (g) => !picked.length || (g.dataset.genres ?? '').split('|').some((x) => picked.includes(x));
    let hits = 0;
    others.clear();
    for (const g of gigs) {
      const ok = words.every((w) => g.dataset.search.includes(w)) && filters.every((f) => f === 'near' || tests[f](g)) && genreOk(g);
      if (ok) others.add(g); // the map shows these, wherever they are
      g.hidden = !ok || (filters.includes('near') && !tests.near(g));
      if (!g.hidden) hits++;
    }
    for (const d of days) d.hidden = !d.querySelector('[data-search]:not([hidden])');
    hideEmptySlots();
    for (const p of periods) p.hidden = !p.querySelector('[data-day]:not([hidden])');
    // Folded months open while searching or filtering, and fold again afterwards (unless you opened them yourself).
    // One you close yourself during a search stays closed until the search is cleared.
    const active = words.length || filters.length || picked.length;
    syncEarlier(active);
    for (const p of folded) {
      if (active && !p.hidden && !p.open && !('shut' in p.dataset)) { p.open = true; p.dataset.auto = ''; }
      if (!active) {
        if ('auto' in p.dataset) { p.open = false; delete p.dataset.auto; }
        delete p.dataset.shut;
      }
    }
    count.textContent = active ? (hits ? count.dataset.hits.replace('#', hits) : count.dataset.none) : '';
    filterCount.textContent = kinds.some((k) => k.checked && k.value) ? '1' : ''; // on the "Filter" button: "Was" is folded behind it (the chips show themselves)
    if (poster?.isConnected) poster.hidden = !!active; // while searching, the list below is the answer
    clear.hidden = !input.value; // the × only shows when there is something to clear
    drawMap(filters.includes('near') && !!here);
    // Keep search and filters in the address, so they can be shared or bookmarked: /?q=punk&f=open
    const url = new URL(location.href);
    for (const [key, value] of [['q', words.length && input.value], ['f', filters.filter((f) => f !== 'near').join(',')], ['g', picked.join(',')]]) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(null, '', url);
  };

  // Phones: the search bar stays pinned while you scroll. A filter tapped deep down the list brings its start (or the
  // map) back under the bar, instead of leaving you somewhere in the middle of a list that just changed.
  const toolbar = document.querySelector('.toolbar');
  const toStart = () => {
    if (getComputedStyle(toolbar).position !== 'sticky') return;
    const target = near && !near.hidden ? near : document.querySelector('.meta');
    const top = target.getBoundingClientRect().top + scrollY - toolbar.offsetHeight - 8;
    if (scrollY > top) scrollTo({ top });
  };
  const applyAndShow = () => { apply(); toStart(); };
  for (const k of [...kinds, ...genreBoxes]) k.addEventListener('change', applyAndShow);
  for (const c of onlys) {
    c.addEventListener('change', async () => {
      if (c.checked && c.value === 'near' && !here) {
        // Finding the position can take a few seconds: open the map right away (whole city, pulsing, "Suche deinen
        // Standort …"), right under the button you tapped, so nothing looks stuck.
        // No scrolling to it: the list above changes once the position is in, so a jump would land in the wrong place.
        c.closest('label').dataset.busy = '';
        near.hidden = false;
        near.dataset.loading = '';
        try {
          here = await locate((at) => { here = at; apply(); }); // a better fix later: distances and the map follow
        } catch {
          near.hidden = true;
          c.checked = false;
          count.textContent = count.dataset.noLocation; // refused, or no GPS / Wi-Fi fix
          return;
        } finally {
          delete c.closest('label').dataset.busy;
          delete near.dataset.loading;
        }
      }
      applyAndShow();
    });
  }

  // The search shows before this script runs, so keep whatever was typed or tapped meanwhile; the address wins.
  const params = new URLSearchParams(location.search);
  input.value = params.get('q') ?? input.value;
  const fromUrl = params.get('f')?.split(',');
  if (fromUrl) for (const k of kinds) k.checked = fromUrl.includes(k.value) || (!k.value && !kinds.some((o) => o.value && fromUrl.includes(o.value)));
  for (const c of onlys) c.checked = c.value !== 'near' && (fromUrl ? fromUrl.includes(c.value) : c.checked); // never ask for your location on load
  const genresFromUrl = params.get('g')?.split(',');
  for (const c of genreBoxes) c.checked = genresFromUrl ? genresFromUrl.includes(c.value) : c.checked;
  input.addEventListener('input', applyAndShow);
  const reset = () => { input.value = ''; apply(); input.focus(); };
  clear.addEventListener('click', reset);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value) reset();
    if (e.key !== 'Enter') return;
    // The keyboard's search key: on touch screens the keyboard closes, and the first result comes into view
    if (touch.matches) input.blur();
    const first = gigs.find((g) => !g.hidden); // lands below the pinned bars (its scroll-margin-top)
    if (!input.value || !first) return;
    // Twice: the first jump shrinks the header, which moves the list up under the pinned bars
    const jump = () => first.scrollIntoView();
    setTimeout(() => { jump(); requestAnimationFrame(() => requestAnimationFrame(jump)); }, 100); // once the keyboard is going
  });
  // Dragging the list with the keyboard open means you are reading the results: it closes, as in phone apps
  addEventListener('touchmove', () => { if (document.activeElement === input) input.blur(); }, { passive: true });
  if (input.value || [...kinds, ...onlys, ...genreBoxes].some((i) => i.checked && i.value)) apply();
}

// Offline copies of the pages you opened (public/sw.js). Keeps files of this site in your browser; sends nothing.
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
