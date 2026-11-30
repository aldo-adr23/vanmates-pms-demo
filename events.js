/* Events (portal page, 2026-11-29). Create a tenant event for a city or chosen houses: it shows in the tenant
   app (Community → Events), pushes "You're invited" to app users and emails everyone a one-tap RSVP link.
   Edit/cancel tells the people going; a reminder goes out at 9:00 local on the day.
   SQL: vanmates-site sql/2026-11-29-app-events.sql (app_event_* RPCs, app-events storage bucket).
   Loaded by index.html after properties.js (uses esc, showToast, window.vmDb.sb, window.properties).

   1. EV_CORE (window.EV_CORE, pure, tested in test/events.test.js): city time zones, local time → UTC, form checks.
   2. The page: New event form (audience preview, cover upload), Upcoming / Past list, attendees, edit, cancel. */
(function () {
  // ── 1. EV_CORE ───────────────────────────────────────────────────────────────
  const CITIES = [["Vancouver", "America/Vancouver"], ["Toronto", "America/Toronto"], ["Montréal", "America/Toronto"]];
  const tzOf = (city) => (CITIES.find(([c]) => c === city) || CITIES[0])[1];
  const cityKey = (c) => String(c || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  // Wall-clock date + time in a time zone → ISO UTC (DST-safe, independent of the browser's zone).
  function zonedToUtc(date, time, tz) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !/^\d{2}:\d{2}$/.test(time || "")) return null;
    const [y, mo, d] = date.split("-").map(Number), [h, mi] = time.split(":").map(Number);
    const guess = Date.UTC(y, mo - 1, d, h, mi);
    const off = (t) => {
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
      return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - t;
    };
    let t = guess - off(guess);
    t = guess - off(t);
    return new Date(t).toISOString();
  }
  // ISO → {date, time} in the city's zone (for the edit form).
  function utcToZoned(iso, tz) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${String(+p.hour % 24).padStart(2, "0")}:${p.minute}` };
  }
  const fmtWhen = (iso, tz) => new Date(iso).toLocaleString("en-CA", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function check(f, nowMs) {
    const e = {};
    if (!String(f.title || "").trim()) e.title = "Add a title";
    else if (String(f.title).trim().length > 120) e.title = "Keep the title under 120 characters";
    if (String(f.body || "").length > 2000) e.body = "Keep the description under 2,000 characters";
    if (String(f.location || "").length > 200) e.location = "Keep the location under 200 characters";
    const at = zonedToUtc(f.date, f.time, tzOf(f.city));
    if (!at) e.when = "Pick a date and time";
    else if (Date.parse(at) < nowMs + 30 * 60e3) e.when = "Pick a time at least 30 minutes from now";
    if (!f.city) e.city = "Pick a city";
    if (f.onlySome && !(f.houses || []).length) e.houses = "Tick at least one house, or send to the whole city";
    if (f.capacity !== "" && f.capacity != null && !(Number.isInteger(+f.capacity) && +f.capacity >= 1 && +f.capacity <= 2000)) e.capacity = "Capacity is a number from 1 to 2,000, or empty";
    if (!f.push && !f.email && !f.editing) e.send = "Choose push, email or both";
    return { errors: e, event_at: at };
  }
  const housesIn = (props, city) => (props || []).filter((p) => p && p.name && !p.deleted_at && cityKey(p.city) === cityKey(city)).map((p) => p.name).sort((a, b) => a.localeCompare(b));
  const EV_CORE = { CITIES, tzOf, zonedToUtc, utcToZoned, fmtWhen, check, housesIn, cityKey };
  window.EV_CORE = EV_CORE;
  if (typeof document === "undefined") return;

  // ── 2. The page ──────────────────────────────────────────────────────────────
  const E = { list: null, loading: false, err: "", tab: "upcoming", form: null, aud: null, audKey: "", busy: false, confirm: false, msg: "",
    open: {}, att: {}, cancelAsk: null, uploading: false };
  const sb = () => window.vmDb && window.vmDb.sb;
  // index.html keeps properties in a top-level `let` (global lexical scope, not on window).
  // eslint-disable-next-line no-undef
  const allProps = () => { try { return typeof properties !== "undefined" ? properties : (window.properties || []); } catch (_) { return window.properties || []; } };
  const h = (s) => (typeof esc === "function" ? esc(s) : String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const toast = (m) => { if (typeof showToast === "function") showToast(m); };
  const rpcErr = (e) => {
    const m = String((e && (e.message || e.code)) || e || "");
    if (/PGRST202|does not exist|Could not find the function/i.test(m)) return "Events aren't switched on yet (app-events SQL not applied).";
    const k = (m.match(/event:(\w+)/) || [])[1];
    return { forbidden: "Only the team can manage events.", no_audience: "No houses match that city.", no_title: "Add a title.", past: "That time has already passed.",
      not_found: "This event was removed or cancelled.", capacity: "Capacity must be at least 1." }[k] || "Couldn't save. Please try again.";
  };
  const blank = () => ({ title: "", body: "", location: "", date: "", time: "19:00", city: "Vancouver", onlySome: false, houses: [], capacity: "", cover_url: "", push: true, email: true, errors: {} });
  const root = () => document.getElementById("ev-root");

  async function load() {
    const c = sb(); if (!c) { E.err = "Not connected."; return; }
    E.loading = true;
    try { const r = await c.rpc("app_events_list", { p_days_back: 120 }); if (r.error) throw r.error; E.list = r.data || []; E.err = ""; }
    catch (e) { E.err = rpcErr(e); }
    E.loading = false;
  }
  async function audience() {
    const f = E.form; if (!f) return;
    const key = f.city + "|" + (f.onlySome ? f.houses.join(",") : "*");
    if (key === E.audKey) return;
    E.audKey = key; E.aud = null; render();
    try {
      // Ticked houses replace the city (none ticked = the whole city).
      const r = await sb().rpc("app_event_audience", { p_city: f.city, p_properties: f.onlySome ? f.houses : null });
      if (r.error) throw r.error;
      if (E.audKey === key) { E.aud = r.data; render(); }
    } catch (e) { if (E.audKey === key) { E.aud = { error: rpcErr(e) }; render(); } }
  }

  function formHtml() {
    const f = E.form, er = f.errors || {};
    const houses = housesIn(allProps(), f.city);
    const err = (k) => (er[k] ? `<div class="ev-err" role="alert">${h(er[k])}</div>` : "");
    const aud = f.editing ? "" : E.aud == null ? `<span class="hb-sub">Counting tenants…</span>` : E.aud.error ? `<span class="ev-err">${h(E.aud.error)}</span>`
      : `<strong>Reaches ${h(E.aud.recipients)} current tenant${E.aud.recipients === 1 ? "" : "s"}</strong> in ${h((E.aud.properties || []).length)} house${(E.aud.properties || []).length === 1 ? "" : "s"} · ${h(E.aud.app_users)} have the app`;
    return `<form id="ev-form" class="ev-card ev-form" novalidate>
      <div class="ev-form-head"><strong>${f.editing ? "Edit event" : "New event"}</strong><button type="button" class="btn btn-ghost tn-mini" data-ev="close">Close</button></div>
      <label class="hb-sub">Title<input class="form-input" name="title" maxlength="120" value="${h(f.title)}" placeholder="Pizza night on the rooftop"></label>${err("title")}
      <label class="hb-sub">Description<textarea class="form-input" name="body" rows="4" maxlength="2000" placeholder="What's happening, what to bring. Links work.">${h(f.body)}</textarea></label>${err("body")}
      <div class="ev-grid">
        <label class="hb-sub">City<select class="form-input" name="city" ${f.editing ? "disabled" : ""}>${CITIES.map(([c]) => `<option ${c === f.city ? "selected" : ""}>${h(c)}</option>`).join("")}</select></label>
        <label class="hb-sub">Date<input class="form-input" type="date" name="date" value="${h(f.date)}"></label>
        <label class="hb-sub">Time (${h(f.city)} time)<input class="form-input" type="time" name="time" value="${h(f.time)}"></label>
        <label class="hb-sub">Capacity (optional)<input class="form-input" name="capacity" inputmode="numeric" placeholder="No limit" value="${h(f.capacity)}"></label>
      </div>${err("when")}${err("capacity")}
      <label class="hb-sub">Location<input class="form-input" name="location" maxlength="200" value="${h(f.location)}" placeholder="Rooftop, 23 W Cordova St"></label>${err("location")}
      <div class="ev-cover">${f.cover_url ? `<img src="${h(f.cover_url)}" alt="">` : ""}
        <label class="btn btn-ghost tn-mini">${E.uploading ? "Uploading…" : f.cover_url ? "Change cover photo" : "Add cover photo (optional)"}<input type="file" accept="image/jpeg,image/png,image/webp" name="cover" hidden></label>
        ${f.cover_url ? `<button type="button" class="btn btn-ghost tn-mini" data-ev="nocover">Remove</button>` : ""}</div>
      ${f.editing ? `<div class="hb-sub">Changing the date, time or location sends an update (push${f.email_invite ? " + email" : ""}) to the people going.</div>` : `
      <label class="ev-check"><input type="checkbox" name="onlySome" ${f.onlySome ? "checked" : ""}> Only some houses in ${h(f.city)}</label>
      ${f.onlySome ? `<div class="ev-houses">${houses.map((n) => `<label class="ev-check"><input type="checkbox" name="house" value="${h(n)}" ${f.houses.includes(n) ? "checked" : ""}> ${h(n)}</label>`).join("") || `<span class="hb-sub">No houses in ${h(f.city)}.</span>`}</div>${err("houses")}` : ""}
      <div class="ev-send"><label class="ev-check"><input type="checkbox" name="push" ${f.push ? "checked" : ""}> Push to app users</label>
        <label class="ev-check"><input type="checkbox" name="email" ${f.email ? "checked" : ""}> Email everyone (one-tap RSVP)</label></div>${err("send")}
      <div class="ev-aud">${aud}</div>`}
      ${E.msg ? `<div class="ev-err" role="alert">${h(E.msg)}</div>` : ""}
      <div class="ev-actions">${E.confirm && !f.editing
        ? `<span>Send the invitation to ${h(E.aud && E.aud.recipients)} tenant${E.aud && E.aud.recipients === 1 ? "" : "s"} now?</span>
           <button type="button" class="btn btn-primary tn-mini" data-ev="send" ${E.busy ? "disabled" : ""}>${E.busy ? "Sending…" : "Yes, publish & invite"}</button>
           <button type="button" class="btn btn-ghost tn-mini" data-ev="unconfirm">Back</button>`
        : `<button type="submit" class="btn btn-primary tn-mini" ${E.busy || E.uploading ? "disabled" : ""}>${f.editing ? (E.busy ? "Saving…" : "Save changes") : "Publish & invite…"}</button>`}</div>
    </form>`;
  }

  function cardHtml(ev) {
    const tz = tzOf(ev.city), cancelled = !!ev.cancelled_at, past = Date.parse(ev.event_at) < Date.now() - 3 * 3600e3;
    const spots = ev.capacity ? `${ev.going} / ${ev.capacity} going` : `${ev.going} going`;
    const att = E.att[ev.id];
    const attHtml = !E.open[ev.id] ? "" : att == null ? `<p class="hb-sub">Loading…</p>` : att.error ? `<p class="ev-err">${h(att.error)}</p>`
      : !att.length ? `<p class="hb-sub">Nobody yet.</p>`
      : `<table class="ev-att"><thead><tr><th>Name</th><th>House</th><th>Email</th></tr></thead><tbody>${att.map((a) => `<tr><td>${h(a.name || "—")}</td><td>${h(a.house || "—")}</td><td>${h(a.email)}</td></tr>`).join("")}</tbody></table>
         <button type="button" class="btn btn-ghost tn-mini" data-ev="copy" data-id="${h(ev.id)}">Copy emails</button>`;
    return `<article class="ev-card${cancelled ? " ev-cancelled" : ""}">
      ${ev.cover_url ? `<img class="ev-thumb" src="${h(ev.cover_url)}" alt="">` : ""}
      <div class="ev-main">
        <div class="ev-title">${h(ev.title)}${cancelled ? ` <span class="ev-pill ev-pill-x">Cancelled</span>` : past ? ` <span class="ev-pill">Ended</span>` : ""}</div>
        <div class="hb-sub">${h(fmtWhen(ev.event_at, tz))} · ${h(ev.city || "Houses")}${ev.location ? " · " + h(ev.location) : ""}</div>
        <div class="ev-stats"><strong>${h(spots)}</strong> · invited ${h(ev.recipients)} · ${ev.email_invite ? `${h(ev.emails_sent)} emails sent${ev.emails_failed ? `, <span class="ev-err">${h(ev.emails_failed)} failed</span>` : ""}` : "no email"}${ev.notify ? " · push on" : ""}${ev.reminded_at ? " · reminder sent" : ""}</div>
        <div class="hb-sub">by ${h(ev.created_by || "team")} · ${h(new Date(ev.created_at).toLocaleDateString("en-CA", { month: "short", day: "numeric" }))}</div>
        <div class="ev-actions">
          <button type="button" class="btn btn-ghost tn-mini" data-ev="att" data-id="${h(ev.id)}">${E.open[ev.id] ? "Hide" : "Who's going"}</button>
          ${!cancelled && !past ? `<button type="button" class="btn btn-ghost tn-mini" data-ev="edit" data-id="${h(ev.id)}">Edit</button>
          ${E.cancelAsk === ev.id ? `<span class="ev-err">Cancel and tell the ${h(ev.going)} going?</span><button type="button" class="btn ev-danger tn-mini" data-ev="cancel-yes" data-id="${h(ev.id)}" ${E.busy ? "disabled" : ""}>Yes, cancel event</button><button type="button" class="btn btn-ghost tn-mini" data-ev="cancel-no">No</button>`
            : `<button type="button" class="btn btn-ghost tn-mini" data-ev="cancel" data-id="${h(ev.id)}">Cancel event</button>`}` : ""}
        </div>${attHtml}
      </div></article>`;
  }

  function render() {
    const r = root(); if (!r) return;
    const list = E.list || [];
    const now = Date.now() - 3 * 3600e3;
    const up = list.filter((e) => Date.parse(e.event_at) >= now && !e.cancelled_at).sort((a, b) => a.event_at.localeCompare(b.event_at));
    const past = list.filter((e) => Date.parse(e.event_at) < now || e.cancelled_at);
    const shown = E.tab === "upcoming" ? up : past;
    r.innerHTML = `<div class="ev-page">
      <div class="ev-top"><div class="ev-tabs">${[["upcoming", `Upcoming (${up.length})`], ["past", `Past & cancelled (${past.length})`]].map(([k, l]) => `<button type="button" class="ev-tab${E.tab === k ? " active" : ""}" data-ev="tab" data-tab="${k}">${l}</button>`).join("")}</div>
        ${E.form ? "" : `<button type="button" class="btn btn-primary tn-mini" data-ev="new">+ New event</button>`}</div>
      ${E.form ? formHtml() : ""}
      ${E.err ? `<p class="ev-err" role="alert">${h(E.err)}</p>` : ""}
      ${E.list == null ? `<p class="hb-sub">Loading events…</p>` : shown.length ? shown.map(cardHtml).join("") : `<p class="hb-sub">${E.tab === "upcoming" ? "No upcoming events. Create one to invite tenants." : "Nothing here yet."}</p>`}
    </div>`;
  }

  function readForm() {
    const fm = document.getElementById("ev-form"); const f = E.form; if (!fm || !f) return;
    for (const k of ["title", "body", "location", "date", "time", "capacity"]) if (fm[k]) f[k] = fm[k].value;
    if (fm.city && !fm.city.disabled) f.city = fm.city.value;
    if (fm.onlySome) f.onlySome = fm.onlySome.checked;
    if (fm.push) f.push = fm.push.checked;
    if (fm.email) f.email = fm.email.checked;
    f.houses = [...fm.querySelectorAll('input[name="house"]:checked')].map((x) => x.value);
  }
  async function upload(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { E.msg = "That photo is over 5 MB. Please pick a smaller one."; render(); return; }
    E.uploading = true; E.msg = ""; render();
    try {
      const ext = (file.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
      const path = `${new Date().toISOString().slice(0, 10)}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const up = await sb().storage.from("app-events").upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) throw up.error;
      E.form.cover_url = sb().storage.from("app-events").getPublicUrl(path).data.publicUrl;
    } catch (e) { E.msg = "Couldn't upload the photo. " + (/bucket/i.test(String(e.message)) ? "(app-events SQL not applied yet)" : "Please try again."); }
    E.uploading = false; render();
  }
  async function submit(confirmed) {
    readForm();
    const f = E.form;
    const c = check({ ...f, editing: !!f.editing }, Date.now());
    f.errors = c.errors; E.msg = "";
    if (Object.keys(c.errors).length) { E.confirm = false; render(); return; }
    if (!f.editing && !confirmed) { E.confirm = true; render(); await audience(); return; }
    E.busy = true; render();
    try {
      const cap = f.capacity === "" ? null : +f.capacity;
      const r = f.editing
        ? await sb().rpc("app_event_update", { p_id: f.editing, p_title: f.title.trim(), p_body: f.body.trim(), p_location: f.location.trim(), p_event_at: c.event_at, p_cover_url: f.cover_url || null, p_capacity: cap })
        : await sb().rpc("app_event_create", { p_city: f.city, p_properties: f.onlySome ? f.houses : null, p_title: f.title.trim(), p_body: f.body.trim(),
            p_location: f.location.trim(), p_event_at: c.event_at, p_cover_url: f.cover_url || null, p_capacity: cap, p_push: f.push, p_email: f.email });
      if (r.error) throw r.error;
      toast(f.editing ? (r.data.notified ? `Saved · ${r.data.notified} going were told` : "Saved") : `Invited ${r.data.recipients} tenants · ${r.data.push} push · ${r.data.email} emails`);
      E.form = null; E.confirm = false; E.aud = null; E.audKey = "";
      await load();
    } catch (e) { E.msg = rpcErr(e); }
    E.busy = false; render();
  }

  let wired = false;
  function wire() {
    if (wired) return; wired = true;
    document.addEventListener("click", async (e) => {
      const b = e.target.closest && e.target.closest("[data-ev]"); if (!b || !root() || !root().contains(b)) return;
      const a = b.dataset.ev, id = Number(b.dataset.id);
      if (a === "tab") { E.tab = b.dataset.tab; render(); return; }
      if (a === "new") { E.form = blank(); E.confirm = false; E.msg = ""; E.audKey = ""; render(); audience(); return; }
      if (a === "close") { E.form = null; E.confirm = false; render(); return; }
      if (a === "unconfirm") { E.confirm = false; render(); return; }
      if (a === "send") { submit(true); return; }
      if (a === "nocover") { readForm(); E.form.cover_url = ""; render(); return; }
      if (a === "edit") {
        const ev = (E.list || []).find((x) => x.id === id); if (!ev) return;
        const z = utcToZoned(ev.event_at, tzOf(ev.city));
        E.form = { ...blank(), editing: id, title: ev.title, body: ev.body || "", location: ev.location || "", date: z.date, time: z.time, city: ev.city || "Vancouver",
          capacity: ev.capacity == null ? "" : String(ev.capacity), cover_url: ev.cover_url || "", email_invite: ev.email_invite };
        E.msg = ""; render(); window.scrollTo(0, 0); return;
      }
      if (a === "att") {
        E.open[id] = !E.open[id]; render();
        if (E.open[id]) { try { const r = await sb().rpc("app_event_attendees", { p_id: id }); if (r.error) throw r.error; E.att[id] = r.data || []; } catch (er) { E.att[id] = { error: rpcErr(er) }; } render(); }
        return;
      }
      if (a === "copy") { const list = E.att[id] || []; try { await navigator.clipboard.writeText(list.map((x) => x.email).join(", ")); toast(`Copied ${list.length} emails`); } catch (_) { toast("Couldn't copy"); } return; }
      if (a === "cancel") { E.cancelAsk = id; render(); return; }
      if (a === "cancel-no") { E.cancelAsk = null; render(); return; }
      if (a === "cancel-yes") {
        E.busy = true; render();
        try { const r = await sb().rpc("app_event_cancel", { p_id: id }); if (r.error) throw r.error; toast(`Cancelled · ${r.data.notified} going were told`); E.cancelAsk = null; await load(); }
        catch (er) { E.err = rpcErr(er); }
        E.busy = false; render(); return;
      }
    });
    document.addEventListener("submit", (e) => { if (e.target && e.target.id === "ev-form") { e.preventDefault(); submit(false); } });
    document.addEventListener("change", (e) => {
      const fm = e.target.form; if (!fm || fm.id !== "ev-form" || !E.form) return;
      if (e.target.name === "cover") { upload(e.target.files && e.target.files[0]); return; }
      if (["city", "onlySome", "house", "push", "email"].includes(e.target.name)) { readForm(); E.confirm = false; render(); if (!E.form.editing) audience(); }
    });
  }
  window.loadEvents = async function () { wire(); render(); await load(); render(); };
  window.EV_PAGE = { state: E, render, load };
})();
