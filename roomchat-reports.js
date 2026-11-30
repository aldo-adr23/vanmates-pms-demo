/* Roommate chat reports (portal page, 2026-11-29). Tenants can report a message in their unit's roommate chat
   (vanmates.com/app → House → Roommate chat). The team does not read chats; it only sees reported messages here,
   with a few messages around them, and can remove the message, remove the person from that unit's chat, or dismiss.
   SQL: vanmates-site sql/2026-11-29-app-roommate-chat.sql (app_unit_chat_reports_list / app_unit_chat_moderate).
   Loaded by index.html after events.js (uses esc, showToast, window.vmDb.sb). */
(function () {
  const R = { list: null, err: "", open: true, busy: 0, photos: {}, ask: null };
  const sb = () => window.vmDb && window.vmDb.sb;
  const h = (s) => (typeof esc === "function" ? esc(s) : String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const toast = (m) => { if (typeof showToast === "function") showToast(m); };
  const when = (iso) => new Date(iso).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const errText = (e) => (/PGRST202|does not exist|Could not find the function/i.test(String((e && e.message) || e)) ? "Roommate chat isn't switched on yet (roommate-chat SQL not applied)." : "Couldn't load reports. Please try again.");
  const root = () => document.getElementById("rcr-root");
  const ACT = { removed: "Message removed", banned: "Person removed from the chat", dismissed: "Dismissed" };

  async function load() {
    try { const r = await sb().rpc("app_unit_chat_reports_list", { p_open_only: R.open }); if (r.error) throw r.error; R.list = r.data || []; R.err = ""; }
    catch (e) { R.err = errText(e); R.list = R.list || []; }
    for (const x of R.list) if (x.message.photo_path && !R.photos[x.message.photo_path]) {
      sb().storage.from("app-unit-chat").createSignedUrl(x.message.photo_path, 600).then((s) => { if (s.data) { R.photos[x.message.photo_path] = s.data.signedUrl; render(); } });
    }
  }
  function card(x) {
    const m = x.message;
    const ctx = (x.context || []).map((c) => `<div class="rcr-ctx${c.body === m.body && c.first_name === m.first_name ? " rcr-hit" : ""}"><b>${h(c.first_name || "—")}</b> ${c.kind === "join" ? "<i>joined</i>" : h(c.body || (c.kind === "photo" ? "[photo]" : ""))}</div>`).join("");
    const done = x.handled_at ? `<div class="hb-sub">${h(ACT[x.action] || x.action)} by ${h(x.handled_by || "team")} · ${h(when(x.handled_at))}</div>` : "";
    const btns = x.handled_at ? "" : R.ask && R.ask.id === x.id
      ? `<span class="rcr-q">${h(R.ask.action === "banned" ? `Remove ${m.first_name || "this person"} from the ${x.property} chat?` : "Remove this message for everyone?")}</span>
         <button class="btn btn-primary tn-mini" data-rcr="${h(R.ask.action)}" data-id="${h(x.id)}" ${R.busy ? "disabled" : ""}>Yes</button><button class="btn btn-ghost tn-mini" data-rcr="no">No</button>`
      : `<button class="btn btn-ghost tn-mini" data-rcr="ask-removed" data-id="${h(x.id)}">Remove message</button>
         <button class="btn btn-ghost tn-mini" data-rcr="ask-banned" data-id="${h(x.id)}">Remove person from chat</button>
         <button class="btn btn-ghost tn-mini" data-rcr="dismissed" data-id="${h(x.id)}">Dismiss</button>`;
    return `<article class="rcr-card">
      <div class="rcr-head"><strong>${h(x.property)}</strong> · reported ${h(when(x.created_at))} by ${h(x.reporter)}</div>
      ${x.reason ? `<div class="rcr-reason">“${h(x.reason)}”</div>` : ""}
      <div class="rcr-msg"><b>${h(m.first_name || "—")}</b> <span class="hb-sub">${h(m.email)} · ${h(when(m.created_at))}${m.removed ? " · removed" : ""}</span>
        ${m.photo_path ? (R.photos[m.photo_path] ? `<a href="${h(R.photos[m.photo_path])}" target="_blank" rel="noopener"><img src="${h(R.photos[m.photo_path])}" alt="Reported photo"></a>` : `<div class="hb-sub">Loading photo…</div>`) : ""}
        ${m.body ? `<div>${h(m.body)}</div>` : ""}</div>
      ${ctx ? `<details><summary class="hb-sub">Messages around it</summary>${ctx}</details>` : ""}
      ${done}<div class="rcr-actions">${btns}</div></article>`;
  }
  function render() {
    const r = root(); if (!r) return;
    const list = R.list;
    r.innerHTML = `<div class="rcr-page">
      <div class="rcr-top"><label class="ev-check"><input type="checkbox" data-rcr="open" ${R.open ? "checked" : ""}> Open reports only</label>
        <span class="hb-sub">The team only sees messages a tenant reported. Chats are otherwise private to each unit.</span></div>
      ${R.err ? `<p class="ev-err" role="alert">${h(R.err)}</p>` : ""}
      ${list == null ? `<p class="hb-sub">Loading…</p>` : list.length ? list.map(card).join("") : `<p class="hb-sub">${R.open ? "No open reports. 🎉" : "No reports yet."}</p>`}
    </div>`;
  }
  async function act(id, action) {
    R.busy = 1; render();
    try { const r = await sb().rpc("app_unit_chat_moderate", { p_report_id: id, p_action: action }); if (r.error) throw r.error; toast(ACT[action]); R.ask = null; await load(); }
    catch (e) { R.err = "Couldn't save. Please try again."; }
    R.busy = 0; render();
  }
  let wired = false;
  function wire() {
    if (wired) return; wired = true;
    document.addEventListener("click", (e) => {
      const b = e.target.closest && e.target.closest("[data-rcr]"); if (!b || !root() || !root().contains(b)) return;
      const a = b.dataset.rcr, id = Number(b.dataset.id);
      if (a === "open") { R.open = b.checked; R.list = null; render(); load().then(render); return; }
      if (a === "ask-removed" || a === "ask-banned") { R.ask = { id, action: a.slice(4) }; render(); return; }
      if (a === "no") { R.ask = null; render(); return; }
      if (a === "removed" || a === "banned" || a === "dismissed") act(id, a);
    });
  }
  window.loadRoomchatReports = async function () { wire(); render(); await load(); render(); };
})();
