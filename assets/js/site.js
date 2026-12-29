(() => {
  "use strict";

  const SUPABASE = "https://bncqcdlzmawlmfworalq.supabase.co";
  const APIKEY = "sb_publishable_yz-vrCD_has1enE2Zh5qyQ_IAz7gk80";
  const NWS_POINTS = "https://api.weather.gov/points/36.8767,-89.5879";
  const OPEN_METEO = "https://api.open-meteo.com/v1/forecast?latitude=36.8767&longitude=-89.5879&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=America%2FChicago&forecast_days=2";
  const TZ = "America/Chicago";

  const $ = (id) => document.getElementById(id);

  const chicagoFormatter = new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    });
  function chicagoParts(date) {
    const parts = {};
    chicagoFormatter.formatToParts(date).forEach((part) => {
      if (part.type !== "literal") parts[part.type] = part.value;
    });
    const hour = Number(parts.hour);
    const minute = Number(parts.minute);
    const second = Number(parts.second);
    const hour12 = hour % 12 || 12;
    const suffix = hour < 12 ? "AM" : "PM";
    return {
      weekday: parts.weekday,
      date: `${parts.month} ${parts.day}, ${parts.year}`,
      digital: `${hour12}:${parts.minute}:${parts.second} ${suffix}`,
      hour,
      minute,
      second
    };
  }

  function startClock() {
    const day = $("clock-day");
    const date = $("clock-date");
    const digital = $("clock-digital");
    const hourHand = $("hand-hour");
    const minuteHand = $("hand-minute");
    const secondHand = $("hand-second");
    if (!day || !digital) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lastDigital = "";
    let lastSecond = -1;
    let now;
    let lastFrame = 0;

    const paint = () => {
      const dateNow = new Date();
      const wholeSecond = Math.floor(dateNow.getTime()/1000);
      if (wholeSecond !== lastSecond) { now = chicagoParts(dateNow); lastSecond = wholeSecond; }
      const fraction = reduce ? 0 : dateNow.getMilliseconds() / 1000;
      const second = now.second + fraction;
      if (now.digital !== lastDigital) {
        day.textContent = now.weekday;
        date.textContent = now.date;
        digital.textContent = now.digital;
        lastDigital = now.digital;
      }
      if (hourHand && minuteHand && secondHand) {
        const secondAngle = second * 6;
        const minuteAngle = now.minute * 6 + second * 0.1;
        const hourAngle = (now.hour % 12) * 30 + now.minute * 0.5 + second * (0.5 / 60);
        secondHand.setAttribute("transform", `rotate(${secondAngle} 100 100)`);
        minuteHand.setAttribute("transform", `rotate(${minuteAngle} 100 100)`);
        hourHand.setAttribute("transform", `rotate(${hourAngle} 100 100)`);
      }
    };

    const loop = (frame = 0) => {
      if (!lastFrame || frame - lastFrame >= 32) { paint(); lastFrame = frame; }
      if (!reduce) requestAnimationFrame(loop);
    };
    loop();
    if (reduce) setInterval(paint, 1000);
  }

  function wmoIcon(code) {
    const svg = (body) =>
      `<svg class="wx-icon" viewBox="0 0 72 72" aria-hidden="true">${body}</svg>`;
    if (code === 0) return svg('<circle cx="36" cy="36" r="12" fill="#e7c56a"/><g stroke="#8a6230" stroke-width="2.4" stroke-linecap="round"><path d="M36 10v7M36 55v7M10 36h7M55 36h7M16 16l5 5M51 51l5 5M56 16l-5 5M21 51l-5 5"/></g>');
    if (code === 1 || code === 2) return svg('<circle cx="26" cy="28" r="10" fill="#e7c56a"/><ellipse cx="40" cy="42" rx="16" ry="11" fill="#8a7360"/>');
    if (code === 3) return svg('<ellipse cx="38" cy="40" rx="18" ry="11" fill="#6e5c4c"/><ellipse cx="26" cy="36" rx="12" ry="9" fill="#8a7360"/>');
    if (code === 45 || code === 48) return svg('<ellipse cx="36" cy="40" rx="20" ry="9" fill="#8a8074"/>');
    if (code >= 51 && code <= 67) return svg('<ellipse cx="36" cy="28" rx="16" ry="10" fill="#6e5c4c"/><g stroke="#3d6280" stroke-width="2" stroke-linecap="round"><path d="M24 44v10M36 42v14M48 44v10"/></g>');
    if (code >= 71 && code <= 77) return svg('<ellipse cx="36" cy="30" rx="16" ry="10" fill="#6e5c4c"/><g fill="#d4b16a"><circle cx="26" cy="50" r="2"/><circle cx="36" cy="54" r="2"/><circle cx="46" cy="48" r="2"/></g>');
    if (code >= 95) return svg('<ellipse cx="36" cy="28" rx="16" ry="10" fill="#5c4e42"/><path d="M34 40l-6 14h8l-4 12 12-16h-8l6-10z" fill="#b89146"/>');
    return svg('<ellipse cx="36" cy="36" rx="16" ry="11" fill="#6e5c4c"/>');
  }

  function wmoText(code) {
    const map = {
      0: "Clear",
      1: "Mainly clear",
      2: "Partly cloudy",
      3: "Overcast",
      45: "Fog",
      48: "Rime fog",
      51: "Light drizzle",
      53: "Drizzle",
      55: "Heavy drizzle",
      61: "Light rain",
      63: "Rain",
      65: "Heavy rain",
      71: "Light snow",
      73: "Snow",
      75: "Heavy snow",
      80: "Rain showers",
      81: "Rain showers",
      82: "Violent rain showers",
      95: "Thunderstorm",
      96: "Thunderstorm with hail",
      99: "Thunderstorm with hail"
    };
    return map[code] || "Current conditions";
  }

  function formatUpdated(date) {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short"
    }).format(date);
  }

  function renderWeather(data) {
    const iconSlot = $("wx-icon-slot");
    const temp = $("wx-temp");
    const cond = $("wx-cond");
    const range = $("wx-range");
    const updated = $("wx-updated");
    const source = $("wx-source");
    if (!temp) return;
    if (data.iconUrl) {
      const img = document.createElement("img");
      img.className = "wx-icon";
      img.alt = "";
      img.width = 72;
      img.height = 72;
      img.src = data.iconUrl;
      iconSlot.replaceChildren(img);
    } else if (iconSlot) {
      iconSlot.innerHTML = wmoIcon(data.code);
    }
    temp.textContent = `${Math.round(data.temp)}°F`;
    cond.textContent = data.condition;
    range.textContent = data.range;
    updated.textContent = `Updated ${formatUpdated(new Date(data.updatedAt))}`;
    source.textContent = data.source;
  }

  function showWeatherUnavailable() {
    const temp = $("wx-temp");
    const cond = $("wx-cond");
    const range = $("wx-range");
    const updated = $("wx-updated");
    const source = $("wx-source");
    if (!temp) return;
    temp.textContent = "—";
    cond.textContent = "Sikeston weather is unavailable right now.";
    range.textContent = "";
    updated.textContent = "";
    source.textContent = "National Weather Service and Open-Meteo did not respond.";
  }

  async function fetchNws() {
    const pointsRes = await fetch(NWS_POINTS, {
      headers: { Accept: "application/geo+json" },
      signal: AbortSignal.timeout(8000)
    });
    if (!pointsRes.ok) throw new Error("points");
    const points = await pointsRes.json();
    const forecastUrl = points.properties && points.properties.forecast;
    const hourlyUrl = points.properties && points.properties.forecastHourly;
    if (!forecastUrl || !hourlyUrl) throw new Error("urls");
    const [forecastRes, hourlyRes] = await Promise.all([
      fetch(forecastUrl, { headers: { Accept: "application/geo+json" }, signal: AbortSignal.timeout(8000) }),
      fetch(hourlyUrl, { headers: { Accept: "application/geo+json" }, signal: AbortSignal.timeout(8000) })
    ]);
    if (!forecastRes.ok || !hourlyRes.ok) throw new Error("forecast");
    const forecast = await forecastRes.json();
    const hourly = await hourlyRes.json();
    const periods = (forecast.properties && forecast.properties.periods) || [];
    const hour = hourly.properties && hourly.properties.periods && hourly.properties.periods[0];
    if (!hour) throw new Error("hour");
    const daytime = periods.find((period) => period.isDaytime);
    const nighttime = periods.find((period) => !period.isDaytime);
    let range = "";
    if (periods[0] && periods[0].isDaytime) {
      range = `Today’s high ${periods[0].temperature}° · Low ${nighttime ? nighttime.temperature + "°" : "—"}`;
    } else if (nighttime && daytime) {
      range = `${nighttime.name} ${nighttime.temperature}° · ${daytime.name} high ${daytime.temperature}°`;
    } else if (daytime) {
      range = `${daytime.name} ${daytime.temperature}°`;
    }
    return {
      temp: hour.temperature,
      condition: hour.shortForecast,
      iconUrl: (hour.icon || "").replace("size=small", "size=medium"),
      range,
      source: "National Weather Service · Sikeston, Missouri",
      updatedAt: new Date().toISOString()
    };
  }

  async function fetchOpenMeteo() {
    const res = await fetch(OPEN_METEO, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error("meteo");
    const data = await res.json();
    const code = data.current.weather_code;
    const high = data.daily.temperature_2m_max[0];
    const low = data.daily.temperature_2m_min[0];
    return {
      temp: data.current.temperature_2m,
      condition: wmoText(code),
      code,
      range: `Today’s high ${Math.round(high)}° · Low ${Math.round(low)}°`,
      source: "Open-Meteo · Sikeston, Missouri",
      updatedAt: new Date().toISOString()
    };
  }

  async function startWeather() {
    if (!$("wx-temp")) return;
    const cacheKey = "btp_wx_v1";
    try {
      const cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
      if (cached && Date.now() - cached.at < 15 * 60 * 1000 && cached.payload) {
        renderWeather(cached.payload);
        return;
      }
    } catch (_) { /* ignore broken cache */ }

    try {
      let payload;
      try {
        payload = await fetchNws();
      } catch (_) {
        payload = await fetchOpenMeteo();
      }
      renderWeather(payload);
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), payload }));
      } catch (_) { /* private mode */ }
    } catch (_) {
      showWeatherUnavailable();
    }
  }

  function storageGet(store, key) {
    try { return store.getItem(key); } catch (_) { return null; }
  }
  function storageSet(store, key, value) {
    try { store.setItem(key, value); } catch (_) { /* ignore */ }
  }

  function randomKey() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function visitorKeys() {
    let visitor = storageGet(localStorage, "btp_records_visitor");
    if (!visitor || !/^[a-f0-9]{32}$/.test(visitor)) {
      visitor = randomKey();
      storageSet(localStorage, "btp_records_visitor", visitor);
    }
    let session = storageGet(sessionStorage, "btp_records_session");
    if (!session || !/^[a-f0-9]{32}$/.test(session)) {
      session = randomKey();
      storageSet(sessionStorage, "btp_records_session", session);
    }
    return { visitor, session };
  }

  function schemaPaused() {
    try { return Number(sessionStorage.getItem("btp_schema_wait") || 0) > Date.now(); }
    catch (_) { return false; }
  }

  function pauseSchema() {
    try { sessionStorage.setItem("btp_schema_wait", String(Date.now() + 15 * 60 * 1000)); }
    catch (_) { /* ignore */ }
  }

  async function armWorker() {
    if (!("serviceWorker" in navigator)) return;
    try {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 1500);
          navigator.serviceWorker.addEventListener("controllerchange", () => {
            clearTimeout(timer);
            resolve();
          }, { once: true });
        });
      }
    } catch (_) { /* direct requests still have a fallback */ }
  }

  let readyPromise = null;
  function schemaReady() {
    if (!readyPromise) {
      readyPromise = (async () => {
        if (schemaPaused()) return false;
        await armWorker();
        try {
          const health = await rpc("btp_records_health");
          if (health && health.pending) pauseSchema();
          return Boolean(health && health.ok);
        } catch (_) {
          return false;
        }
      })();
    }
    return readyPromise;
  }

  async function rpc(name, body, token) {
    if (schemaPaused()) {
      const error = new Error("schema");
      error.status = 404;
      throw error;
    }
    const headers = {
      apikey: APIKEY,
      Authorization: "Bearer " + (token || APIKEY),
      "Content-Type": "application/json",
      Accept: "application/json"
    };
    const response = await fetch(`${SUPABASE}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(8000)
    });
    if (response.status === 404) pauseSchema();
    if (!response.ok) {
      const error = new Error("rpc");
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  function paintCounter(total, unique) {
    const drums = $("visit-drums");
    const status = $("visit-status");
    const uniqueEl = $("unique-count");
    const live = $("visit-live");
    if (!drums) return;
    const text = String(total);
    const padded = text.padStart(Math.max(5, text.length), "0");
    drums.replaceChildren();
    for (const digit of padded) {
      const span = document.createElement("span");
      span.className = "drum";
      span.textContent = digit;
      drums.append(span);
    }
    if (status) status.textContent = "Counted visits";
    if (uniqueEl) uniqueEl.textContent = String(unique);
    if (live) live.textContent = `${total} counted visits. ${unique} unique visitors.`;
  }

  function paintCounterWaiting(unavailable = false) {
    const drums = $("visit-drums");
    const status = $("visit-status");
    const uniqueEl = $("unique-count");
    if (!drums) return;
    drums.replaceChildren();
    const span = document.createElement("span");
    span.className = "drum dash";
    span.textContent = "—";
    drums.append(span);
    if (status) status.textContent = unavailable ? "Live count unavailable" : "Syncing live counter";
    const live = $("visit-live");
    if (live) live.textContent = unavailable ? "Live visit tally is unavailable right now." : "Syncing live counter.";
    if (uniqueEl) uniqueEl.textContent = "—";
  }

  function publicVisitPath() {
    const path = location.pathname;
    return path === "/" || path === "/index.html" || /^\/songs\/[a-z0-9-]+\/(?:index\.html)?$/.test(path) || /^\/(memory-book|southeast-missouri-country-storytelling)\/(?:index\.html)?$/.test(path);
  }
  function externalReferrer() {
    try { const url = new URL(document.referrer); return url.origin === location.origin ? null : url.origin; } catch (_) { return null; }
  }
  function waitVisible() {
    if (document.visibilityState === "visible") return Promise.resolve();
    return new Promise(resolve => {
      const check = () => { if (document.visibilityState === "visible") { document.removeEventListener("visibilitychange",check); resolve(); } };
      document.addEventListener("visibilitychange",check);
    });
  }
  async function startCounter() {
    const hasCounter = Boolean($("visit-drums"));
    if (!publicVisitPath() || (!hasCounter && navigator.webdriver)) return;
    await waitVisible();
    paintCounterWaiting();
    if (!(await schemaReady())) { paintCounterWaiting(true); return; }
    const keys = visitorKeys();
    try {
      const data = await rpc("btp_records_record_visit", {
        visitor_key: keys.visitor,
        session_key: keys.session,
        path: location.pathname || "/",
        referrer: externalReferrer()
      });
      if (!data || data.ok === false || typeof data.total_visits !== "number") {
        paintCounterWaiting(true);
        return;
      }
      paintCounter(data.total_visits, data.unique_visitors);
    } catch (_) {
      paintCounterWaiting(true);
    }
  }

  async function track(eventType, songSlug) {
    if (navigator.webdriver || document.visibilityState !== "visible" || !(await schemaReady())) return;
    const keys = visitorKeys();
    const body = JSON.stringify({
      event_type: eventType,
      song_slug: songSlug || null,
      path: location.pathname || "/",
      referrer: externalReferrer(),
      visitor_key: keys.visitor
    });
    try {
      fetch(`${SUPABASE}/rest/v1/rpc/btp_records_record_event`, {
        method: "POST",
        headers: {
          apikey: APIKEY,
          Authorization: "Bearer " + APIKEY,
          "Content-Type": "application/json"
        },
        body,
        keepalive: true
      }).catch(() => {});
    } catch (_) { /* schema may not be applied yet */ }
  }

  function songCard(song) {
    const article = document.createElement("article");
    article.className = "song-card";
    article.dataset.slug = song.slug;
    const img = document.createElement("img");
    img.src = song.artwork_url;
    if (/^https:\/\/is\d+-ssl\.mzstatic\.com\/.*\/600x600bb\.jpg$/.test(song.artwork_url)) {
      img.srcset = [240,360,600].map(w => song.artwork_url.replace("600x600bb.jpg", `${w}x${w}bb.jpg`) + ` ${w}w`).join(", ");
      img.sizes = "(max-width: 350px) 92vw, (max-width: 640px) 31vw, (max-width: 850px) 46vw, (max-width: 1050px) 31vw, 285px";
    }
    img.alt = `Cover art for ${song.title} by Blake Pierce`;
    img.width = 600;
    img.height = 600;
    img.loading = "lazy";
    img.decoding = "async";
    const body = document.createElement("div");
    body.className = "body";
    const h3 = document.createElement("h3");
    const page = document.createElement("a");
    page.href = song.page_path || "#sounds";
    page.textContent = song.title;
    h3.append(page);
    const meta = document.createElement("p");
    meta.className = "meta";
    meta.textContent = [song.genre || "Country", song.duration_label, song.release_date, song.explicit_flag === "explicit" ? "Explicit" : ""].filter(Boolean).join(" · ");
    const blurb = document.createElement("p");
    blurb.className = "blurb";
    blurb.textContent = song.blurb || "";
    const actions = document.createElement("div");
    actions.className = "card-actions";
    if (song.page_path) {
      const story = document.createElement("a");
      story.href = song.page_path;
      story.textContent = "Song Story / Lyrics";
      story.className = "story-action";
      actions.append(story);
    }
    const listen = document.createElement("a");
    listen.href = song.apple_url;
    listen.target = "_blank";
    listen.rel = "noopener noreferrer";
    listen.dataset.appleSong = song.slug;
    listen.textContent = "Listen on Apple Music";
    listen.className = "listen-action";
    actions.prepend(listen);
    body.append(h3, meta, blurb, actions);
    article.append(img, body);
    return article;
  }

  async function loadCatalog() {
    const grid = $("song-grid");
    if (!grid) return;
    if (!(await schemaReady())) return;
    try {
      const songs = await rpc("btp_records_list_songs", {});
      if (!Array.isArray(songs) || songs.length === 0) return;
      const existing = new Map();
      grid.querySelectorAll("[data-slug]").forEach((node) => existing.set(node.dataset.slug, node));
      const next = document.createDocumentFragment();
      const removedSlugs = new Set(["nothing-new-under-the-sun", "henrys-girl", "long-live-the-western-king", "dry-your-eyes"]);
      songs.forEach((song) => {
        if (!song || !song.slug || !song.apple_url || removedSlugs.has(song.slug)) return;
        const node = existing.get(song.slug);
        if (node) {
          node.hidden = false;
          next.append(node);
          existing.delete(song.slug);
        } else {
          next.append(songCard(song));
        }
      });
      // Featured videos can precede Apple Music availability. Keep those static cards visible until a verified store link is added.
      existing.forEach((node) => {
        if (node.dataset.slug === "heckemeyer-hoodlums" || node.dataset.slug === "missouri-dark-knight" || node.dataset.slug === "bring-me-back-to-the-80s" || node.dataset.slug === "livin-on-the-faultline") next.append(node);
        else node.hidden = true;
      });
      grid.replaceChildren(next);
      refreshCatalogFilter();
    } catch (_) { /* keep the static catalog */ }
  }

  const sikestonPicks = new Set(["sikeston", "feelin-alive-on-i-55", "rain-aint-runnin-us-off", "nobody-to-somebody"]);
  let catalogCollection = "all";

  function normalized(value) {
    return String(value).normalize("NFKD").toLowerCase()
      .replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }

  function refreshCatalogFilter() {
    const grid = $("song-grid");
    const search = $("song-search");
    if (!grid || !search) return;
    const query = normalized(search.value).split(/\s+/).filter(Boolean);
    const cards = [...grid.querySelectorAll("article[data-slug]")];
    let count = 0;
    cards.forEach(card => {
      const content = normalized(card.textContent + " " + card.dataset.slug);
      const matches = (catalogCollection !== "sikeston" || sikestonPicks.has(card.dataset.slug))
        && query.every(word => content.includes(word));
      card.hidden = !matches;
      if (matches) count++;
    });
    const result = $("song-count");
    if (result) result.textContent = count + " of " + cards.length + " songs";
    const empty = $("catalog-empty");
    if (empty) empty.hidden = count !== 0;
  }

  function bindCatalogFilter() {
    const tools = $("catalog-tools");
    const search = $("song-search");
    if (!tools || !search) return;
    tools.hidden = false;
    search.addEventListener("input", refreshCatalogFilter);
    tools.querySelectorAll("[data-collection]").forEach(button => {
      button.addEventListener("click", () => {
        catalogCollection = button.dataset.collection;
        tools.querySelectorAll("[data-collection]").forEach(peer => {
          peer.setAttribute("aria-pressed", String(peer === button));
        });
        refreshCatalogFilter();
      });
    });
    refreshCatalogFilter();
  }

  function bindMobileMenu() {
    const button = document.querySelector(".menu-toggle");
    const nav = $("primary-navigation");
    if (!button || !nav) return;
    const mobile = window.matchMedia("(max-width: 640px)");
    function close() {
      button.setAttribute("aria-expanded", "false");
      nav.hidden = mobile.matches;
    }
    function resize() {
      button.hidden = !mobile.matches;
      close();
    }
    button.addEventListener("click", () => {
      const open = button.getAttribute("aria-expanded") !== "true";
      button.setAttribute("aria-expanded", String(open));
      nav.hidden = !open;
    });
    nav.addEventListener("click", event => {
      if (mobile.matches && event.target.closest("a")) close();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && button.getAttribute("aria-expanded") === "true") {
        close();
        button.focus();
      }
    });
    if (mobile.addEventListener) mobile.addEventListener("change", resize);
    else if (mobile.addListener) mobile.addListener(resize);
    resize();
  }

  function bindAppleClicks() {
    document.addEventListener("click", (event) => {
      const link = event.target.closest("a[data-apple-song]");
      if (!link || !event.isTrusted) return;
      track("apple_click", link.dataset.appleSong);
    });
  }

  function bindLandmarks() {
    let lastFocus = null;
    document.querySelectorAll("[data-landmark]").forEach((button) => {
      button.addEventListener("click", () => {
        const dialog = $(button.dataset.landmark);
        if (!dialog || typeof dialog.showModal !== "function") return;
        lastFocus = button;
        dialog.showModal();
      });
    });
    document.querySelectorAll("dialog.drawer").forEach((dialog) => {
      dialog.addEventListener("click", (event) => {
        const rect = dialog.getBoundingClientRect();
        const inside = event.clientX >= rect.left && event.clientX <= rect.right &&
          event.clientY >= rect.top && event.clientY <= rect.bottom;
        if (!inside) dialog.close();
      });
      dialog.addEventListener("close", () => {
        if (lastFocus) lastFocus.focus();
      });
      dialog.querySelectorAll("[data-close]").forEach((button) => {
        button.addEventListener("click", () => dialog.close());
      });
    });
  }

  function trackSongView() {
    const slug = document.body.dataset.song;
    if (!slug) return;
    const seen = storageGet(sessionStorage, "btp_seen_" + slug);
    if (seen) return;
    storageSet(sessionStorage, "btp_seen_" + slug, "1");
    track("song_view", slug);
  }

  // Preserve original artwork if an optional smaller CDN variant is unavailable.
  document.addEventListener("error", event => {
    const img = event.target;
    if (img instanceof HTMLImageElement && img.hasAttribute("srcset")) { img.removeAttribute("srcset"); img.removeAttribute("sizes"); }
  }, true);
  bindMobileMenu();
  bindCatalogFilter();
  startClock();
  startWeather();
  startCounter();
  loadCatalog();
  bindAppleClicks();
  bindLandmarks();
  trackSongView();
})();
