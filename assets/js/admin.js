(() => {
  "use strict";

  const SUPABASE = "https://bncqcdlzmawlmfworalq.supabase.co";
  const APIKEY = "sb_publishable_yz-vrCD_has1enE2Zh5qyQ_IAz7gk80";

  const $ = (id) => document.getElementById(id);
  let token = null;

  function say(message) {
    const text = message || "";
    $("auth-status").textContent = text;
    const dash = $("dash-status");
    if (dash) dash.textContent = text;
  }

  async function api(path, options = {}) {
    const headers = {
      apikey: APIKEY,
      Accept: "application/json",
      ...(options.headers || {})
    };
    if (options.token) headers.Authorization = "Bearer " + options.token;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(SUPABASE + path, {
      method: options.method || "GET",
      headers,
      body: options.body,
      signal: AbortSignal.timeout(12000)
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }
    if (!response.ok) {
      const error = new Error("request");
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  function rpc(name, body, userToken) {
    return api("/rest/v1/rpc/" + name, {
      method: "POST",
      token: userToken || APIKEY,
      body: JSON.stringify(body || {})
    });
  }

  function missingSchema(error) {
    if (!error) return false;
    if (error.status === 404) return true;
    const code = error.data && error.data.code;
    return code === "PGRST202" || code === "PGRST205" || code === "42P01";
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
    } catch (_) { /* the setup notice still covers a direct failure */ }
  }

  async function checkSchema() {
    const box = $("setup");
    await armWorker();
    try {
      const health = await rpc("btp_records_health");
      if (health && health.ok) {
        box.hidden = true;
        return true;
      }
      box.hidden = false;
      $("setup-detail").textContent = "The btp_records schema is not on this Supabase project yet.";
      return false;
    } catch (error) {
      box.hidden = false;
      $("setup-detail").textContent = missingSchema(error)
        ? "The btp_records schema is not on this Supabase project yet."
        : "The catalog could not be reached. If you have not run the SQL yet, start there.";
      return false;
    }
  }

  function signOut(message) {
    const current = token;
    token = null;
    $("memory-admin-list")?.replaceChildren();
    $("dashboard").hidden = true;
    $("login-panel").hidden = false;
    $("password").value = "";
    say(message || "Signed out.");
    if (current) {
      api("/auth/v1/logout?scope=local", { method: "POST", token: current }).catch(() => {});
    }
  }

  function cell(text) {
    const td = document.createElement("td");
    td.textContent = text;
    return td;
  }

  function table(headers, rows) {
    const tableEl = document.createElement("table");
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    headers.forEach((header) => {
      const th = document.createElement("th");
      th.textContent = header;
      hr.append(th);
    });
    thead.append(hr);
    const tbody = document.createElement("tbody");
    rows.forEach((row) => {
      const tr = document.createElement("tr");
      row.forEach((value) => tr.append(cell(value)));
      tbody.append(tr);
    });
    tableEl.append(thead, tbody);
    return tableEl;
  }

  function renderOverview(data) {
    const set = (id, value) => { $(id).textContent = String(value); };
    set("stat-visits", data.total_visits);
    set("stat-unique", data.unique_visitors);
    set("stat-apple", data.apple_outbound_clicks);
    set("stat-songs", data.song_page_views);
    const ranges = $("ranges");
    ranges.replaceChildren(table(
      ["Range", "Visits", "Unique visitors", "Song page views", "Apple Music outbound clicks"],
      ["day", "week", "month"].map((key) => {
        const row = data.ranges[key] || {};
        const label = key === "day" ? "Today" : key === "week" ? "Last 7 days" : "Last 30 days";
        return [label, row.visits ?? 0, row.unique_visitors ?? 0, row.song_views ?? 0, row.apple_clicks ?? 0];
      })
    ));
    const daily = $("daily");
    daily.replaceChildren();
    const days = data.daily || [];
    if (!days.length) {
      daily.textContent = "No daily totals yet.";
    } else {
      const max = Math.max(...days.map((day) => Number(day.visits) || 0), 1);
      days.slice(-14).forEach((day) => {
        const p = document.createElement("p");
        p.textContent = `${day.day}: ${day.visits} visits · ${day.unique_visitors} new uniques · ${day.song_views} song views · ${day.apple_clicks} outbound clicks`;
        const bar = document.createElement("div");
        bar.className = "bar";
        const span = document.createElement("span");
        span.style.width = `${Math.round(((Number(day.visits) || 0) / max) * 100)}%`;
        bar.append(span);
        daily.append(p, bar);
      });
    }
    const top = $("top-songs");
    const songs = data.top_songs || [];
    top.replaceChildren(songs.length ? table(
      ["Song", "Song page views", "Apple Music outbound clicks"],
      songs.map((song) => [song.title || song.slug, song.views, song.apple_clicks])
    ) : document.createTextNode("No song page views yet."));
    const refs = data.referrers || [];
    $("referrers").replaceChildren(refs.length ? table(
      ["Referrer", "Counted visits"],
      refs.map((row) => [row.referrer || "direct", row.count])
    ) : document.createTextNode("No referrers yet."));
    const regions = data.regions || [];
    $("regions").replaceChildren(regions.length ? table(
      ["Region", "Counted visits"],
      regions.map((row) => [row.region === "unreported" ? "Not reported" : row.region, row.count])
    ) : document.createTextNode("No region data yet. Country is stored only when the request includes a country header."));
  }

  function field(labelText, input) {
    const label = document.createElement("label");
    label.append(document.createTextNode(labelText), input);
    return label;
  }

  function input(value, type = "text") {
    const el = document.createElement("input");
    el.type = type;
    el.value = value || "";
    return el;
  }

  function songEditor(song, isNew) {
    const form = document.createElement("form");
    form.className = "song-editor";
    const title = document.createElement("h3");
    title.textContent = isNew ? "Add a song" : song.title;
    const slug = input(song.slug || "");
    if (!isNew) slug.readOnly = true;
    const name = input(song.title || "");
    const apple = input(song.apple_url || "", "url");
    const art = input(song.artwork_url || "", "url");
    const artLarge = input(song.artwork_large_url || "", "url");
    const page = input(song.page_path || "");
    const date = input(song.release_date || "", "date");
    const duration = input(song.duration_label || "");
    const genre = input(song.genre || "Country");
    const explicit = input(song.explicit_flag || "");
    const blurb = document.createElement("textarea");
    blurb.value = song.blurb || "";
    const active = document.createElement("input");
    active.type = "checkbox";
    active.checked = song.is_active !== false;
    const activeLabel = document.createElement("label");
    activeLabel.className = "check";
    activeLabel.append(active, document.createTextNode("Active on the homepage"));
    const row = document.createElement("div");
    row.className = "row-2";
    row.append(
      field("Title", name),
      field("Slug", slug),
      field("Apple Music URL", apple),
      field("Artwork URL", art),
      field("Large artwork URL", artLarge),
      field("Lyrics page path", page),
      field("Release date", date),
      field("Duration", duration),
      field("Genre", genre),
      field("Explicit flag", explicit)
    );
    const save = document.createElement("button");
    save.type = "submit";
    save.textContent = isNew ? "Add song" : "Save";
    form.append(title, row, field("Short description", blurb), activeLabel, save);
    if (!isNew) {
      const up = document.createElement("button");
      up.type = "button";
      up.className = "secondary";
      up.textContent = "Move up";
      const down = document.createElement("button");
      down.type = "button";
      down.className = "secondary";
      down.textContent = "Move down";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "warn";
      remove.textContent = "Remove";
      up.addEventListener("click", () => move(song.slug, "up"));
      down.addEventListener("click", () => move(song.slug, "down"));
      remove.addEventListener("click", () => removeSong(song.slug, song.title));
      active.addEventListener("change", () => setActive(song.slug, active.checked));
      form.append(up, down, remove);
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      saveSong({
        slug: slug.value.trim(),
        title: name.value.trim(),
        apple_url: apple.value.trim(),
        artwork_url: art.value.trim(),
        artwork_large_url: artLarge.value.trim(),
        page_path: page.value.trim(),
        release_date: date.value,
        duration_label: duration.value.trim(),
        genre: genre.value.trim(),
        explicit_flag: explicit.value.trim(),
        blurb: blurb.value.trim(),
        is_active: active.checked
      }, save);
    });
    return form;
  }

  function payloadError(code) {
    const map = {
      slug: "Use a lowercase slug with letters, numbers, and hyphens.",
      title: "Add a title.",
      apple_url: "Apple Music links have to start with https://music.apple.com/.",
      artwork_url: "Artwork needs an https URL.",
      forbidden: "This account is not on the BTP Records allowlist.",
      invalid: "That song could not be saved."
    };
    return map[code] || "Could not save that song.";
  }

  async function saveSong(song, button) {
    button.disabled = true;
    say("Saving…");
    try {
      const result = await rpc("btp_records_admin_save_song", { song }, token);
      if (!result || result.ok === false) {
        say(payloadError(result && result.error));
        return;
      }
      say("Saved.");
      await refresh();
    } catch (error) {
      say(missingSchema(error) ? "Run supabase/btp_records_schema.sql first." : "Could not save. Try again.");
    } finally {
      button.disabled = false;
    }
  }

  async function move(slug, direction) {
    say("Reordering…");
    try {
      const result = await rpc("btp_records_admin_move_song", { song_slug: slug, direction }, token);
      if (!result || result.ok === false) { say("Could not reorder."); return; }
      await refresh();
      say("Order updated.");
    } catch (_) { say("Could not reorder."); }
  }

  async function setActive(slug, active) {
    try {
      const result = await rpc("btp_records_admin_set_active", { song_slug: slug, active }, token);
      if (!result || result.ok === false) { say("Could not update that song."); return; }
      say(active ? "Song is on the homepage." : "Song is hidden from the homepage.");
    } catch (_) { say("Could not update that song."); }
  }

  async function removeSong(slug, title) {
    if (!confirm(`Remove “${title}” from the approved catalog? The static lyrics page, if one exists, stays published until you delete that file.`)) return;
    try {
      const result = await rpc("btp_records_admin_delete_song", { song_slug: slug }, token);
      if (!result || result.ok === false) { say("Could not remove that song."); return; }
      say("Removed from the catalog.");
      await refresh();
    } catch (_) { say("Could not remove that song."); }
  }

  function renderSongs(songs) {
    const list = $("catalog");
    list.replaceChildren();
    (songs || []).forEach((song) => list.append(songEditor(song, false)));
    list.append(songEditor({ genre: "Country", is_active: true }, true));
  }

  let memoryPage = 0;
  let memoryBusy = false;
  const memoryPageSize = 30;
  function memoryNode(tag, value, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = value;
    return node;
  }
  async function loadMemories(reset = true) {
    if (!token || memoryBusy) return;
    const sessionToken = token;
    const filter = $("memory-admin-filter");
    const status = $("memory-admin-status");
    const list = $("memory-admin-list");
    const more = $("memory-admin-more");
    if (reset) { memoryPage = 0; list.replaceChildren(); }
    memoryBusy = true;
    filter.disabled = true;
    $("memory-admin-refresh").disabled = true;
    more.disabled = true;
    status.textContent = "Loading memories…";
    try {
      const state = filter.value;
      if (!["pending","approved","rejected"].includes(state)) throw new Error("filter");
      const rows = await api("/rest/v1/btp_records_memories?select=id,display_name,hometown,era,story,status,created_at&status=eq." + state + "&order=created_at.desc,id.desc&limit=" + (memoryPageSize + 1) + "&offset=" + (memoryPage * memoryPageSize), {token: sessionToken});
      if (token !== sessionToken) return;
      if (!Array.isArray(rows)) throw new Error("response");
      rows.slice(0, memoryPageSize).forEach(row => {
        const entry = document.createElement("article");
        entry.className = "memory-review";
        entry.append(memoryNode("h3", row.display_name), memoryNode("p", [row.hometown,row.era,new Date(row.created_at).toLocaleDateString("en-US")].filter(Boolean).join(" · ")), memoryNode("p", row.story, "memory-text"));
        const actions = state === "pending" ? [["Approve & publish","approved"],["Reject","rejected"]] : state === "approved" ? [["Unpublish","rejected"]] : [["Approve & publish","approved"]];
        for (const [label,next] of actions) {
          const b = memoryNode("button", label);
          b.type = "button";
          b.className = next === "approved" ? "" : "secondary";
          b.addEventListener("click", async () => {
            if (!token || memoryBusy) return;
            if (next === "approved" && !confirm("Publish this memory publicly with the contributor’s chosen name and hometown?")) return;
            const activeToken = token;
            const buttons = entry.querySelectorAll("button");
            buttons.forEach(x => x.disabled = true);
            status.textContent = "Saving review…";
            try {
              const result = await api("/rest/v1/btp_records_memories?id=eq." + encodeURIComponent(row.id) + "&status=eq." + state + "&select=id,status", {method:"PATCH",token:activeToken,headers:{Prefer:"return=representation"},body:JSON.stringify({status:next})});
              if (token !== activeToken) return;
              if (!Array.isArray(result) || result.length !== 1 || result[0].status !== next) throw new Error("not updated");
              await loadMemories();
              if (token === activeToken) status.textContent = next === "approved" ? "Memory published." : "Memory is not public.";
            } catch (_) {
              if (token === activeToken) status.textContent = "Could not save. Refresh and verify the entry; sign in again if needed.";
            } finally { buttons.forEach(x => x.disabled = false); }
          });
          entry.append(b);
        }
        list.append(entry);
      });
      more.hidden = rows.length <= memoryPageSize;
      if (rows.length > memoryPageSize) memoryPage += 1;
      status.textContent = list.children.length ? list.children.length + " entries shown." : "No entries in this category yet.";
    } catch (_) {
      if (token === sessionToken) status.textContent = "Could not load memories. Try refreshing or sign in again.";
    } finally {
      memoryBusy = false;
      filter.disabled = false;
      $("memory-admin-refresh").disabled = false;
      more.disabled = false;
    }
  }
  $("memory-admin-filter").addEventListener("change", () => loadMemories());
  $("memory-admin-refresh").addEventListener("click", () => loadMemories());
  $("memory-admin-more").addEventListener("click", () => loadMemories(false));

  async function refresh() {
    const overview = await rpc("btp_records_admin_overview", {}, token);
    if (!overview || overview.ok === false) {
      signOut(overview && overview.error === "forbidden"
        ? "That account is not on the BTP Records admin allowlist."
        : "Could not open the dashboard.");
      return;
    }
    renderOverview(overview);
    const songs = await rpc("btp_records_admin_songs", {}, token);
    if (!songs || songs.ok === false) {
      say("The catalog could not be loaded.");
      return;
    }
    renderSongs(songs.songs || []);
  }

  $("login").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("login-button");
    button.disabled = true;
    say("Signing in…");
    let next = null;
    try {
      const email = $("email").value.trim();
      const password = $("password").value;
      $("password").value = "";
      const session = await api("/auth/v1/token?grant_type=password", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      next = session && session.access_token;
      if (!next) throw new Error("token");
      const overview = await rpc("btp_records_admin_overview", {}, next);
      if (!overview || overview.ok === false) {
        api("/auth/v1/logout?scope=local", { method: "POST", token: next }).catch(() => {});
        say(overview && overview.error === "forbidden"
          ? "That account is not on the BTP Records admin allowlist."
          : "The dashboard did not open.");
        return;
      }
      token = next;
      next = null;
      $("login-panel").hidden = true;
      $("dashboard").hidden = false;
      renderOverview(overview);
      const songs = await rpc("btp_records_admin_songs", {}, token);
      renderSongs((songs && songs.songs) || []);
      say("Signed in. A refresh will ask you to sign in again.");
      await loadMemories();
    } catch (error) {
      if (next) api("/auth/v1/logout?scope=local", { method: "POST", token: next }).catch(() => {});
      if (missingSchema(error)) {
        $("setup").hidden = false;
        say("Sign-in reached Supabase, but btp_records is not installed yet. Run the SQL, then try again.");
      } else if (error.status === 400 || error.status === 401 || error.status === 422) {
        say("That sign-in didn’t work. Check the email and password.");
      } else {
        say("Couldn’t connect to sign-in. Please try again.");
      }
    } finally {
      button.disabled = false;
    }
  });

  $("logout").addEventListener("click", () => signOut("Signed out."));
  checkSchema();
})();
