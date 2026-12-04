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
  const E = { list: null, loading: false, err: "", tab: "upcoming", form: null, aud: null, audKey: "", busy: false, msg: "", done: null, discardAsk: false,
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
  let formSeq = 0;
  const DRAFT = "vm-ev-draft";
  const dirty = (f) => !!(f && !f.editing && (String(f.title || "").trim() || String(f.body || "").trim() || String(f.location || "").trim() || f.cover_url));
  function saveDraft() { try { if (E.form && !E.form.editing && dirty(E.form)) { const { errors, _k, ...d } = E.form; localStorage.setItem(DRAFT, JSON.stringify(d)); } } catch (_) {} }
  function dropDraft() { try { localStorage.removeItem(DRAFT); } catch (_) {} }
  function loadDraft() { try { const d = JSON.parse(localStorage.getItem(DRAFT) || "null"); return d && typeof d === "object" ? d : null; } catch (_) { return null; } }
  const blank = () => ({ _k: ++formSeq, title: "", body: "", location: "", date: "", time: "19:00", city: "Vancouver", onlySome: false, houses: [], capacity: "", cover_url: "", push: true, email: true, errors: {} });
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
    if (f.onlySome && !f.houses.length) { E.aud = { error: "Tick at least one house (or choose every tenant in the city)." }; render(); return; }
    try {
      // Ticked houses replace the city (none ticked = the whole city).
      const r = await sb().rpc("app_event_audience", { p_city: f.city, p_properties: f.onlySome ? f.houses : null });
      if (r.error) throw r.error;
      if (E.audKey === key) { E.aud = r.data; render(); }
    } catch (e) { if (E.audKey === key) { E.aud = { error: rpcErr(e) }; render(); } }
  }

  // Plain numbers for the send line and the button: "41 tenants · 12 get a push · 41 get an email".
  function reach() {
    const f = E.form, a = E.aud;
    if (!a) return { ready: false, line: "Counting who will get it…" };
    if (a.error) return { ready: false, line: a.error, err: true };
    const n = Number(a.recipients) || 0, apps = Math.min(Number(a.app_users) || 0, n), houses = (a.properties || []).length;
    if (!n) return { ready: false, line: `Nobody to invite: no current tenants in ${f.onlySome ? "the ticked houses" : f.city}.`, err: true };
    // People actually told now: everyone by email, or only the app users by push.
    const told = f.email ? n : f.push ? apps : 0;
    if (!told) return { ready: false, err: true, line: `None of these ${n} tenants has the app, so a push reaches nobody. Tick email.` };
    const pl = (k, one, many) => (k === 1 ? one : many);
    const how = [f.push ? `${apps} ${pl(apps, "has", "have")} the app and ${pl(apps, "gets", "get")} a push notification` : "",
      f.email ? `${pl(n, "they get", `all ${n} get`)} an email with a one-tap “I'm going” button` : ""].filter(Boolean).join("; ");
    const picked = f.onlySome ? `<div class="ev-picked">Ticked: ${f.houses.map(h).join(", ")}</div>` : "";
    return { ready: true, n: told, line: `<strong>${h(n)} current tenant${pl(n, "", "s")}</strong> in ${h(houses)} house${pl(houses, "", "s")}${how ? ": " + h(how) : ""}.`
      + (f.push && !f.email && apps < n ? ` <span class="ev-warn">${h(n - apps)} without the app won't hear about it (they'll only see it if they open the app). Tick email to reach everyone.</span>` : "") + picked };
  }
  // What tenants will see: the app's event card + the push text (functions/_lib/app-notify-text.mjs event_invite).
  function previewHtml() {
    const f = E.form; if (!f) return "";
    const at = zonedToUtc(f.date, f.time, tzOf(f.city));
    const when = at ? fmtWhen(at, tzOf(f.city)) : "";
    const body = String(f.body || "").trim();
    return `<div class="evp-label">How tenants will see it</div>
      <div class="evp-push"><span class="evp-app">VANMATES · now</span><strong>You're invited: ${h(f.title.trim() || "Your event title")}</strong><span>${h(when ? when + " · Tap to RSVP" : "Tap to RSVP")}</span></div>
      <div class="evp-card">${f.cover_url ? `<img src="${h(f.cover_url)}" alt="">` : `<div class="evp-nocover">No cover photo</div>`}
        <div class="evp-body"><div class="evp-title">${h(f.title.trim() || "Your event title")}</div>
          <div class="evp-when">${h(when || "Date and time")}</div>
          ${f.location.trim() ? `<div class="evp-where"><b>Where</b> ${h(f.location.trim())}</div>` : ""}
          ${body ? `<p class="evp-text">${h(body.length > 260 ? body.slice(0, 260) + "…" : body)}</p>` : ""}
          <div class="evp-spots">${f.capacity ? `${h(f.capacity)} spots left` : "0 going"}</div>
          <span class="evp-btn">I'm going</span></div></div>`;
  }
  function formHtml() {
    const f = E.form, er = f.errors || {};
    const houses = housesIn(allProps(), f.city);
    const err = (k) => (er[k] ? `<div class="ev-err" role="alert">${h(er[k])}</div>` : "");
    const bad = (k) => (er[k] ? " ev-bad" : "");
    const r = f.editing ? null : reach();
    const nErr = Object.keys(er).length;
    const btn = f.editing ? (E.busy ? "Saving…" : "Save changes")
      : E.busy ? "Publishing…" : E.uploading ? "Wait for the photo…" : r.ready ? `Publish & notify ${r.n} tenant${r.n === 1 ? "" : "s"}` : "Publish & notify";
    const step = (n, t) => `<div class="ev-step"><span>${n}</span>${t}</div>`;
    return `<div class="ev-compose"><form id="ev-form" data-k="${h(f._k)}" class="ev-card ev-form" novalidate>
      <div class="ev-form-head"><strong>${f.editing ? "Edit event" : "New event"}</strong>
        ${E.discardAsk ? `<span class="ev-actions"><span class="ev-err">Discard this event?</span><button type="button" class="btn ev-danger tn-mini" data-ev="discard">Discard</button><button type="button" class="btn btn-ghost tn-mini" data-ev="keep">Keep editing</button></span>`
          : `<button type="button" class="btn btn-ghost tn-mini" data-ev="close">${f.editing ? "Close" : "Close"}</button>`}</div>
      ${E.note ? `<div class="ev-note">${h(E.note)}</div>` : ""}
      ${step(1, "What's happening")}
      <label class="hb-sub">Title<input class="form-input${bad("title")}" name="title" maxlength="120" value="${h(f.title)}" placeholder="Pizza night on the rooftop"></label>${err("title")}
      <label class="hb-sub">Description<textarea class="form-input${bad("body")}" name="body" rows="4" maxlength="2000" placeholder="What's happening, what to bring. Links work.">${h(f.body)}</textarea></label>${err("body")}
      <div class="ev-cover">${f.cover_url ? `<img src="${h(f.cover_url)}" alt="">` : ""}
        <label class="btn btn-ghost tn-mini">${E.uploading ? "Uploading…" : f.cover_url ? "Change cover photo" : "Add cover photo (optional)"}<input type="file" accept="image/jpeg,image/png,image/webp" name="cover" hidden></label>
        ${f.cover_url ? `<button type="button" class="btn btn-ghost tn-mini" data-ev="nocover">Remove</button>` : ""}</div>
      ${step(2, "When and where")}
      <div class="ev-grid">
        <label class="hb-sub">City<select class="form-input" name="city" ${f.editing ? "disabled" : ""}>${CITIES.map(([c]) => `<option ${c === f.city ? "selected" : ""}>${h(c)}</option>`).join("")}</select></label>
        <label class="hb-sub">Date<input class="form-input${bad("when")}" type="date" name="date" value="${h(f.date)}"></label>
        <label class="hb-sub">Time (${h(f.city)} time)<input class="form-input${bad("when")}" type="time" name="time" value="${h(f.time)}"></label>
        <label class="hb-sub">Spots (optional)<input class="form-input${bad("capacity")}" name="capacity" inputmode="numeric" placeholder="No limit" value="${h(f.capacity)}"></label>
      </div>${err("when")}${err("capacity")}
      <label class="hb-sub">Location<input class="form-input${bad("location")}" name="location" maxlength="200" value="${h(f.location)}" placeholder="Rooftop, 23 W Cordova St"></label>${err("location")}
      ${f.editing ? `<div class="ev-aud">Changing the date, time or location sends an update (push${f.email_invite ? " + email" : ""}) to the people going.</div>` : `
      ${step(3, "Who gets it")}
      <div class="ev-who">
        <label class="ev-check"><input type="radio" name="who" value="city" ${f.onlySome ? "" : "checked"}> Every tenant in ${h(f.city)}</label>
        <label class="ev-check"><input type="radio" name="who" value="some" ${f.onlySome ? "checked" : ""}> Only some houses</label></div>
      ${f.onlySome ? `<div class="ev-houses${bad("houses")}">${houses.length ? `<div class="ev-hall"><button type="button" class="btn btn-ghost tn-mini" data-ev="hall">Tick all</button><button type="button" class="btn btn-ghost tn-mini" data-ev="hnone">Clear</button><span class="hb-sub">${h(f.houses.length)} ticked</span></div>` : ""}${houses.map((n) => `<label class="ev-check"><input type="checkbox" name="house" value="${h(n)}" ${f.houses.includes(n) ? "checked" : ""}> ${h(n)}</label>`).join("") || `<span class="hb-sub">No houses in ${h(f.city)}.</span>`}</div>${err("houses")}` : ""}
      <div class="ev-send"><label class="ev-check"><input type="checkbox" name="push" ${f.push ? "checked" : ""}> App notification</label>
        <label class="ev-check"><input type="checkbox" name="email" ${f.email ? "checked" : ""}> Email (reaches tenants without the app too)</label></div>${err("send")}
      <div class="ev-aud${r.err ? " ev-aud-err" : ""}">${r.line}</div>`}
      ${nErr ? `<div class="ev-err ev-fix" role="alert">Nothing was sent yet: fix ${nErr === 1 ? "the highlighted field" : `the ${nErr} highlighted fields`} above.</div>` : ""}
      ${E.msg ? `<div class="ev-err" role="alert">${h(E.msg)}</div>` : ""}
      <div class="ev-actions ev-go"><button type="submit" class="btn btn-primary" ${E.busy || E.uploading || (!f.editing && !r.ready && !r.err && E.aud == null) ? "disabled" : ""}>${h(btn)}</button>
        ${f.editing ? "" : `<span class="hb-sub">Goes out right away. You can edit or cancel it later.</span>`}</div>
    </form><aside class="ev-preview" id="ev-preview">${previewHtml()}</aside></div>`;
  }
  function doneHtml() {
    const d = E.done; if (!d) return "";
    return `<div class="ev-done" role="status"><div><strong>✓ “${h(d.title)}” is published.</strong> ${d.edited ? h(d.text) : `Invited ${h(d.recipients)} tenant${d.recipients === 1 ? "" : "s"}: ${h(d.push)} push notification${d.push === 1 ? "" : "s"} to phones · ${h(d.email)} email${d.email === 1 ? "" : "s"}. It's in the app under Community → Events.`}</div>
      <button type="button" class="btn btn-ghost tn-mini" data-ev="done-x" aria-label="Dismiss">✕</button></div>`;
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
    readForm(); saveDraft();
    const list = E.list || [];
    const now = Date.now() - 3 * 3600e3;
    const up = list.filter((e) => Date.parse(e.event_at) >= now && !e.cancelled_at).sort((a, b) => a.event_at.localeCompare(b.event_at));
    const past = list.filter((e) => Date.parse(e.event_at) < now || e.cancelled_at);
    const shown = E.tab === "upcoming" ? up : past;
    r.innerHTML = `<div class="ev-page">
      <div class="ev-top"><div class="ev-tabs">${[["upcoming", `Upcoming (${up.length})`], ["past", `Past & cancelled (${past.length})`]].map(([k, l]) => `<button type="button" class="ev-tab${E.tab === k ? " active" : ""}" data-ev="tab" data-tab="${k}">${l}</button>`).join("")}</div>
        ${E.form ? "" : `<button type="button" class="btn btn-primary tn-mini" data-ev="new">+ New event</button>`}</div>
      ${doneHtml()}
      ${E.form ? formHtml() : ""}
      ${E.err ? `<p class="ev-err" role="alert">${h(E.err)}</p>` : ""}
      ${E.list == null ? `<p class="hb-sub">Loading events…</p>` : shown.length ? shown.map(cardHtml).join("") : `<p class="hb-sub">${E.tab === "upcoming" ? "No upcoming events. Create one to invite tenants." : "Nothing here yet."}</p>`}
    </div>`;
  }

  function readForm() {
    const fm = document.getElementById("ev-form"); const f = E.form; if (!fm || !f || fm.dataset.k !== String(f._k)) return;
    for (const k of ["title", "body", "location", "date", "time", "capacity"]) if (fm[k]) f[k] = fm[k].value;
    if (fm.city && !fm.city.disabled) f.city = fm.city.value;
    const who = fm.querySelector('input[name="who"]:checked'); if (who) f.onlySome = who.value === "some";
    if (fm.push) f.push = fm.push.checked;
    if (fm.email) f.email = fm.email.checked;
    if (f.onlySome) f.houses = [...fm.querySelectorAll('input[name="house"]:checked')].map((x) => x.value);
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
  async function submit() {
    readForm();
    const f = E.form;
    const c = check({ ...f, editing: !!f.editing }, Date.now());
    f.errors = c.errors; E.msg = "";
    if (Object.keys(c.errors).length) { render(); const el = document.querySelector("#ev-form .ev-bad"); if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.focus({ preventScroll: true }); } return; }
    if (!f.editing) { const r = reach(); if (!r.ready) { E.msg = E.aud == null ? "Still counting who will get it. Try again in a second." : ""; render(); if (E.aud == null) audience(); return; } }
    E.busy = true; render();
    try {
      const cap = f.capacity === "" ? null : +f.capacity;
      const r = f.editing
        ? await sb().rpc("app_event_update", { p_id: f.editing, p_title: f.title.trim(), p_body: f.body.trim(), p_location: f.location.trim(), p_event_at: c.event_at, p_cover_url: f.cover_url || null, p_capacity: cap })
        : await sb().rpc("app_event_create", { p_city: f.city, p_properties: f.onlySome ? f.houses : null, p_title: f.title.trim(), p_body: f.body.trim(),
            p_location: f.location.trim(), p_event_at: c.event_at, p_cover_url: f.cover_url || null, p_capacity: cap, p_push: f.push, p_email: f.email });
      if (r.error) throw r.error;
      const d = r.data || {};
      if (f.editing) { const t = d.notified ? `Saved. The ${d.notified} going were told about the change.` : "Saved."; toast(t); E.done = { title: f.title.trim(), edited: true, text: t }; }
      else { const apps = Math.min(Number(E.aud && E.aud.app_users) || 0, Number(d.recipients) || 0); toast(`Invited ${d.recipients} tenants · ${apps} push · ${d.email} emails`); E.done = { title: f.title.trim(), recipients: d.recipients, push: f.push ? apps : 0, email: d.email }; dropDraft(); }
      E.form = null; E.aud = null; E.audKey = ""; E.tab = "upcoming"; E.discardAsk = false; E.note = "";
      await load();
      window.scrollTo(0, 0);
    } catch (e) { E.msg = rpcErr(e) + " Nothing was sent."; }
    E.busy = false; render();
  }

  let wired = false;
  function wire() {
    if (wired) return; wired = true;
    document.addEventListener("click", async (e) => {
      const b = e.target.closest && e.target.closest("[data-ev]"); if (!b || !root() || !root().contains(b)) return;
      const a = b.dataset.ev, id = Number(b.dataset.id);
      if (a === "tab") { E.tab = b.dataset.tab; render(); return; }
      if (a === "new") { const d = loadDraft(); E.form = { ...blank(), ...(d || {}), _k: formSeq, errors: {} }; E.done = null; E.msg = ""; E.note = d ? "We kept the event you hadn't finished. Carry on, or Close → Discard to start over." : ""; E.audKey = ""; E.discardAsk = false; render(); audience(); return; }
      if (a === "close") { E.note = ""; readForm(); if (dirty(E.form)) { E.discardAsk = true; render(); return; } E.form = null; E.msg = ""; dropDraft(); render(); return; }
      if (a === "discard") { E.note = ""; E.form = null; E.discardAsk = false; E.msg = ""; dropDraft(); render(); return; }
      if (a === "keep") { E.discardAsk = false; render(); return; }
      if (a === "done-x") { E.done = null; render(); return; }
      if (a === "hall" || a === "hnone") { readForm(); E.form.houses = a === "hall" ? housesIn(allProps(), E.form.city) : []; render(); audience(); return; }
      if (a === "nocover") { readForm(); E.form.cover_url = ""; render(); return; }
      if (a === "edit") {
        const ev = (E.list || []).find((x) => x.id === id); if (!ev) return;
        const z = utcToZoned(ev.event_at, tzOf(ev.city));
        E.done = null; E.form = { ...blank(), editing: id, title: ev.title, body: ev.body || "", location: ev.location || "", date: z.date, time: z.time, city: ev.city || "Vancouver",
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
    document.addEventListener("submit", (e) => { if (e.target && e.target.id === "ev-form") { e.preventDefault(); submit(); } });
    // Live preview while typing (no full re-render, so the cursor stays put).
    document.addEventListener("input", (e) => {
      const fm = e.target.form; if (!fm || fm.id !== "ev-form" || !E.form) return;
      readForm(); saveDraft();
      const pv = document.getElementById("ev-preview"); if (pv) pv.innerHTML = previewHtml();
    });
    window.addEventListener("beforeunload", (e) => { readForm(); if (dirty(E.form) && !E.busy) { saveDraft(); e.preventDefault(); e.returnValue = ""; } });
    document.addEventListener("change", (e) => {
      const fm = e.target.form; if (!fm || fm.id !== "ev-form" || !E.form) return;
      if (e.target.name === "cover") { upload(e.target.files && e.target.files[0]); return; }
      if (e.target.name === "city") { readForm(); E.form.houses = []; render(); if (!E.form.editing) audience(); return; }
      if (["who", "house", "push", "email"].includes(e.target.name)) { readForm(); render(); if (!E.form.editing) audience(); return; }
      if (["date", "time", "capacity"].includes(e.target.name)) { readForm(); const pv = document.getElementById("ev-preview"); if (pv) pv.innerHTML = previewHtml(); }
    });
  }
  function css() {
    if (document.getElementById("ev-ux-css")) return;
    const st = document.createElement("style"); st.id = "ev-ux-css";
    st.textContent = `.ev-compose{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:start}
@media (max-width:900px){.ev-compose{grid-template-columns:1fr}}
.ev-form label.hb-sub{display:grid;gap:5px;font-size:12.5px;font-weight:600;color:var(--ink,#2B211A)}
.ev-form .form-input{width:100%;box-sizing:border-box}
.ev-form textarea.form-input{min-height:96px}
.ev-form .ev-grid{grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}
.ev-note{font-size:13px;padding:8px 12px;border-radius:10px;background:#EEF3FB;color:#1F3A5F}
.ev-step{display:flex;align-items:center;gap:8px;font-weight:700;font-size:14px;margin-top:8px;padding-top:10px;border-top:1px solid var(--line,#eee)}
.ev-step:first-of-type{border-top:0;padding-top:0}
.ev-step span{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--ink,#2B211A);color:#fff;font-size:12px}
.ev-who{display:flex;gap:18px;flex-wrap:wrap}
.ev-hall{grid-column:1/-1;display:flex;gap:8px;align-items:center}
.ev-bad{border-color:#B3261E !important;box-shadow:0 0 0 1px #B3261E}
.ev-houses.ev-bad{box-shadow:none}
.ev-aud-err{background:#FDE7E5;color:#8C1D18}
.ev-picked{margin-top:6px;font-size:12.5px;color:#4a4038}
.ev-warn{display:block;margin-top:4px;color:#8C4A00}
.ev-fix{font-weight:600}
.ev-go{padding-top:6px}.ev-go .btn-primary{padding:10px 18px;font-size:14px}
.ev-done{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:12px 14px;border-radius:12px;background:#E6F4EA;color:#14532D;font-size:13.5px}
.ev-preview{position:sticky;top:12px;display:grid;gap:10px}
.evp-label{font-size:12px;font-weight:700;text-transform:none;color:var(--muted,#6b625a)}
.evp-push{display:grid;gap:2px;padding:10px 12px;border-radius:14px;background:#F2F2F2;font-size:12.5px}
.evp-app{font-size:10.5px;color:#777;letter-spacing:.4px}
.evp-card{border:1px solid var(--line,#e5e0d8);border-radius:16px;overflow:hidden;background:#fff}
.evp-card img{width:100%;height:130px;object-fit:cover;display:block}
.evp-nocover{height:56px;display:grid;place-items:center;background:#F5EEDF;color:#8a7f73;font-size:12px}
.evp-body{padding:12px;display:grid;gap:5px;font-size:13px}
.evp-title{font-family:Georgia,serif;font-weight:700;font-size:17px;line-height:1.2}
.evp-when{color:#6b625a}
.evp-text{margin:0;white-space:pre-wrap;line-height:1.45}
.evp-spots{color:#6b625a;font-size:12px}
.evp-btn{display:block;text-align:center;padding:9px;border-radius:999px;background:#B94A3F;color:#fff;font-weight:700}`;
    document.head.appendChild(st);
  }
  window.loadEvents = async function () { css(); wire(); render(); await load(); render(); };
  window.EV_PAGE = { state: E, render, load };
})();
