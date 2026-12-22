// arrivals-core.js — pure logic for arrivals.html (roster arrival emails). No DOM, no Supabase.
// Tested by test/arrivals-core.test.js and test/arrivals-email.test.js.
//
// The email shell below (brand tokens, blocks, renderEmail) is a VERBATIM copy of the Vanmates
// email template, scripts/n8n/email-template.js ("Brand tokens" through renderEmail). The n8n
// "Portal - Arrivals Send" workflow pastes this same builder, so the portal preview is the email
// that gets sent. test/arrivals-email.test.js fails if the paste drifts by a single byte.
// Never edit the paste here: change email-template.js and re-paste.
//
// Wrapped in an IIFE so the paste's top-level names (T, row, chip, ...) never leak into the page.
(function () {
/* ARR-CORE-START */
/* ---- Brand tokens ------------------------------------------------------ */

/* Mirrors the :root palette in index.html, with two deliberate departures,
   both forced by email rather than taste:

   • muted is #7A6E5E here, not the portal's #8A7B6C. Footer and label text is
     12-13px, where WCAG AA wants 4.5:1. On the #FFFDF8 card the portal value
     lands near 3.9:1 and this one clears 5:1. The lighter token is fine at the
     portal's larger sizes and not fine here.
   • card is #FFFDF8, not the portal's #FFFFFF. Pure white against the cream
     page reads as a seam in every client that honours the background.

   Both values are already in the two emails that were branded by hand, so this
   codifies what is being sent today rather than changing it. */
const T = {
  cream:  "#FAF5ED",
  card:   "#FFFDF8",
  line:   "#E4DBC9",
  ink:    "#2B211A",
  muted:  "#7A6E5E",
  red:    "#B94A3F",
  green:  "#5C8A6B",
  amber:  "#C8923A",
  amberSoft: "#F4E5C7",
  greenSoft: "#E2EDDF",

  /* Neither webfont loads in Gmail, Outlook or Apple Mail — they are declared
     so the handful of clients that do honour them match the site, and the
     fallbacks are chosen to degrade to the right shape rather than the right
     name: a transitional serif for headings, a neutral grotesque for body. */
  serif: "'Playfair Display', Georgia, 'Times New Roman', serif",
  sans:  "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
};

/* Status chips. The tone carries the colour; the heading's italic emphasis
   stays brand red in every email, so a host scanning an inbox sees one
   consistent sender rather than eight differently-coloured ones. */
const TONES = {
  good:  { fg: "#3F6B4E", bg: T.greenSoft, bd: "#CBDFC7" },
  warn:  { fg: "#8A6420", bg: T.amberSoft, bd: "#E8D3A4" },
  brand: { fg: T.red,     bg: "#F3DDD8",   bd: "#E7C6BE" }
};

const PAD = "0 36px";

/* ---- Blocks ------------------------------------------------------------ */

/* Every block returns a full <tr>. Composing at row level rather than nesting
   divs is what keeps Outlook's Word renderer honest: it drops most of what a
   div can do and almost none of what a table row can. */
const row = (inner, pad) => `<tr><td style="padding:${pad}">${inner}</td></tr>`;

/* Hidden first line. Without it the client previews whatever text comes first,
   which for a table-based email is usually nothing at all. */
function preheader(text) {
  return `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${T.cream};font-size:1px;line-height:1px">${text}</div>`;
}

function logo() {
  return row(
    `<a href="https://vanmates.com/" style="text-decoration:none;color:${T.red};font-family:${T.serif};font-size:22px;font-weight:700;letter-spacing:-0.01em">vanmates</a>`,
    "32px 36px 0"
  );
}

function chip(tone, label) {
  const c = TONES[tone] || TONES.brand;
  return row(
    `<span style="display:inline-block;padding:5px 12px;border-radius:999px;background:${c.bg};border:1px solid ${c.bd};color:${c.fg};font-family:${T.sans};font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase">${label}</span>`,
    "18px 36px 0"
  );
}

/* The heading accepts one *emphasised* span, marked with asterisks, rendered
   as the italic red clause the two hand-built emails already use. */
function heading(text) {
  const html = text.replace(
    /\*(.+?)\*/g,
    `<span style="color:${T.red};font-style:italic;font-weight:500">$1</span>`
  );
  return row(
    `<h1 style="margin:0;font-family:${T.serif};font-size:28px;line-height:1.18;font-weight:600;color:${T.ink}">${html}</h1>`,
    "12px 36px 0"
  );
}

function paragraphs(list) {
  const html = list
    .map(p => `<p style="margin:0 0 12px;font-size:16px;line-height:1.55;color:${T.ink}">${p}</p>`)
    .join("");
  return row(html, "16px 36px 0");
}

/* Label/value pairs. Right-aligned values give the amounts a common edge, so
   a host comparing two payout emails can see at a glance which is larger. */
function details(pairs) {
  const body = pairs.map(([label, value], i) => {
    const bt = i === 0 ? "" : `border-top:1px solid ${T.line};`;
    return `<tr>
      <td style="${bt}padding:9px 0;color:${T.muted};font-size:14px;line-height:1.5">${label}</td>
      <td align="right" style="${bt}padding:9px 0;color:${T.ink};font-size:14px;line-height:1.5;font-weight:600">${value}</td>
    </tr>`;
  }).join("");
  return row(
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="font-family:${T.sans};border-top:1px solid ${T.line};border-bottom:1px solid ${T.line}">${body}</table>`,
    "20px 36px 0"
  );
}

/* The one line the reader must not miss — "nothing for you to do", "your place
   is not affected". A left rule rather than a filled panel: it survives dark
   mode inversion legibly, where a tinted block often does not. */
function notice(tone, text) {
  const c = TONES[tone] || TONES.warn;
  return row(
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
      <tr><td style="border-left:3px solid ${c.fg};padding:2px 0 2px 14px">
        <p style="margin:0;font-size:15px;line-height:1.55;color:${T.ink}">${text}</p>
      </td></tr>
    </table>`,
    "20px 36px 0"
  );
}

/* Pill button. Outlook squares the corners off — border-radius is unsupported
   there — which is why the colour and padding sit on the <td>, not the <a>:
   the shape degrades, the target does not shrink. */
function cta(label, url) {
  return row(
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0">
      <tr><td bgcolor="${T.red}" style="background:${T.red};border-radius:999px">
        <a href="${url}" style="display:inline-block;padding:13px 26px;font-family:${T.sans};font-size:15px;font-weight:600;color:#FFFDF8;text-decoration:none">${label}</a>
      </td></tr>
    </table>`,
    "24px 36px 0"
  );
}

function footnote(text) {
  return row(
    `<p style="margin:0;font-size:13px;line-height:1.5;color:${T.muted}">${text}</p>`,
    "18px 36px 0"
  );
}

/* The lead sentence is per-email, not fixed. Several of these emails already
   end with their own "just reply and we will help" line, and a template that
   always prepends a second one produces two reply-to-us sentences back to back
   — which is how a designed system starts reading as a mail merge. Pass
   `signoff: { lead: null }` where the copy above already covers it. */
function signoff(spec) {
  const lead = (spec && typeof spec === "object")
    ? spec.lead
    : "If anything looks wrong, just reply to this email.";
  const leadHtml = lead ? `${lead}<br>` : "";
  return row(
    `<p style="margin:0;font-size:15px;line-height:1.55;color:${T.ink}">${leadHtml}<span style="font-family:${T.serif};font-size:17px;color:${T.red};font-weight:600;font-style:italic">— The Vanmates team</span></p>`,
    "24px 36px 0"
  );
}

function footer() {
  return row(
    `<p style="margin:0;font-size:12px;line-height:1.6;color:${T.muted}">Vanmates Accommodation Inc. &middot; Vancouver, BC &middot; <a href="mailto:hello@vanmates.com" style="color:${T.muted}">hello@vanmates.com</a></p>`,
    "24px 36px 28px"
  );
}

/* ---- Shell ------------------------------------------------------------- */

/* bgcolor is set alongside every background style because Outlook reads the
   attribute and ignores the property; without it the card floats on white. */
function renderEmail(spec) {
  const blocks = [logo()];
  if (spec.chip) blocks.push(chip(spec.chip.tone, spec.chip.label));
  blocks.push(heading(spec.heading));
  if (spec.intro && spec.intro.length) blocks.push(paragraphs(spec.intro));
  if (spec.rows && spec.rows.length) blocks.push(details(spec.rows));
  /* The button normally follows the explanation. It moves ahead of it when the
     copy refers to the button — "please use the button above" printed above the
     button is the kind of error that survives review because each half reads
     correctly on its own. */
  if (spec.ctaBeforeBody && spec.cta) blocks.push(cta(spec.cta.label, spec.cta.url));
  if (spec.body && spec.body.length) blocks.push(paragraphs(spec.body));
  if (spec.notice) blocks.push(notice(spec.notice.tone, spec.notice.text));
  if (!spec.ctaBeforeBody && spec.cta) blocks.push(cta(spec.cta.label, spec.cta.url));
  if (spec.footnote) blocks.push(footnote(spec.footnote));
  if (spec.signoff !== false) blocks.push(signoff(spec.signoff));
  blocks.push(row(`<div style="border-top:1px solid ${T.line};font-size:0;line-height:0">&nbsp;</div>`, "28px 36px 0"));
  blocks.push(footer());

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${spec.subject}</title></head>
<body style="margin:0;padding:0;background:${T.cream};font-family:${T.sans};color:${T.ink};-webkit-font-smoothing:antialiased">
${preheader(spec.preheader)}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${T.cream}" style="background:${T.cream}">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" bgcolor="${T.card}" style="max-width:600px;width:100%;background:${T.card};border:1px solid ${T.line};border-radius:14px">
${blocks.join("\n")}
</table>
</td></tr>
</table>
</body></html>`;
}

/* ---- END email-template paste ---------------------------------------- */

/* ---- Welcome layout (design E, 2026-12-10) --------------------------------
   The arrival-instructions and booking-welcome emails: a photo header like vanmates.com, a move-in / room /
   move-out card, then the email's own sections and a "get the app" banner. Built from table rows like the shell
   above. The photo's dark fade, curved bottom and rounded corners are baked into the image (email clients drop CSS
   gradients); Outlook for Windows shows no background image and falls back to the dark bgcolor, which the white
   heading still reads on. The card's negative top margin (overlap on the curve) is honoured by Apple Mail and
   ignored by clients that strip it, where the card simply starts under the curve. Images: scripts/email-images.py. */
var WEL_IMG = "https://portal.vanmates.com/email/";
var APP_IOS_URL = "https://apps.apple.com/ca/app/vanmates-housing/id6469110267";
var APP_ANDROID_URL = "https://play.google.com/store/apps/details?id=com.vanmates.appz";
var APP_WEB_URL = "https://vanmates.com/app";
var WEL_SERIF = "'Playfair Display', Georgia, 'Times New Roman', serif";

function welRow(inner, pad) { return '<tr><td class="wel-pad" style="padding:' + pad + '">' + inner + "</td></tr>"; }
function welH2(text) {
  return '<h2 style="margin:0;font-family:' + WEL_SERIF + ';font-size:22px;line-height:1.25;font-weight:600;color:#2B211A">' + text + "</h2>";
}
function welP(html, extra) {
  return '<p style="margin:0 0 12px;font-size:16px;line-height:1.55;color:#2B211A' + (extra || "") + '">' + html + "</p>";
}
function welHero(w) {
  // Photo is a real <img> (Gmail strips CSS/attribute background images): dark logo bar -> photo strip that
  // fades into the dark heading panel -> curved bottom edge image. Every client shows the same thing.
  var pill = w.pill ? '<span style="display:inline-block;padding:5px 12px;border:1px solid #CFC4B4;border-radius:999px;font-size:12px;font-weight:600;color:#FFFDF8;background-color:#54463B">' + w.pill + "</span>" : "";
  return '<tr><td class="wel-pad" bgcolor="#2B211A" style="background:#2B211A;padding:26px 36px 6px;border-radius:14px 14px 0 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>'
    + '<td><a href="https://vanmates.com/" style="text-decoration:none;color:#FFFDF8;font-family:' + WEL_SERIF + ';font-size:22px;font-weight:700">vanmates</a></td>'
    + '<td align="right">' + pill + "</td></tr></table></td></tr>"
    + '<tr><td bgcolor="#2B211A" style="background:#2B211A;font-size:0;line-height:0"><img src="' + WEL_IMG + w.photo + '" width="598" alt="" style="display:block;border:0;width:100%;max-width:598px;height:auto"></td></tr>'
    + '<tr><td class="wel-pad" bgcolor="#2B211A" style="background:#2B211A;padding:0 36px 18px">'
    + '<p style="margin:0;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#FAF5ED">' + w.eyebrow + "</p>"
    + '<h1 style="margin:8px 0 0;font-family:' + WEL_SERIF + ';font-size:34px;line-height:1.15;font-weight:600;color:#FFFDF8">' + w.heading + "</h1>"
    + (w.sub ? '<p style="margin:10px 0 0;font-size:16px;line-height:1.5;color:#FAF5ED">' + w.sub + "</p>" : "")
    + "</td></tr>"
    + '<tr><td style="font-size:0;line-height:0"><img src="' + WEL_IMG + 'welcome-curve.png" width="598" alt="" style="display:block;border:0;width:100%;max-width:598px;height:auto"></td></tr>';
}
function welSummary(cells) {
  if (!cells.length) return "";
  var pct = Math.floor(100 / cells.length) + "%";
  var tds = cells.map(function (c, i) {
    return '<td class="wel-cell" valign="top" width="' + pct + '" style="padding:16px 18px;' + (i ? "border-left:1px solid #E4DBC9;" : "") + '">'
      + '<p style="margin:0;font-size:12px;line-height:1.4;color:#736457">' + c[0] + "</p>"
      + '<p style="margin:4px 0 0;font-size:15px;line-height:1.35;font-weight:700;color:#2B211A">' + c[1] + "</p>"
      + (c[2] ? '<p style="margin:2px 0 0;font-size:13px;line-height:1.4;color:#736457">' + c[2] + "</p>" : "") + "</td>";
  }).join("");
  return welRow('<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#FFFDF8" style="position:relative;z-index:2;margin-top:-30px;background:#FFFDF8;border:1px solid #E4DBC9;border-radius:12px;box-shadow:0 6px 18px rgba(43,33,26,0.10)"><tr>' + tds + "</tr></table>", "0 28px");
}
function welCircle(n) {
  return '<td valign="top" width="28" style="width:28px;padding:0 14px 0 0"><div style="width:28px;height:28px;line-height:28px;border-radius:14px;background:#EFE7D4;color:#2B211A;font-size:14px;font-weight:700;text-align:center">' + n + "</div></td>";
}
// steps: [{label, sub?, value?, link?:[text,url]}] -> numbered rows; value is the code at the right.
function welSteps(steps) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:14px;border-bottom:1px solid #E4DBC9">'
    + steps.map(function (s, i) {
      var left = '<p style="margin:0;font-size:16px;line-height:1.45;color:#2B211A' + (s.strong ? ";font-weight:600" : "") + '">' + s.label + "</p>"
        + (s.sub ? '<p style="margin:2px 0 0;font-size:14px;line-height:1.45;color:#736457">' + s.sub + "</p>" : "")
        + (s.link ? '<a href="' + s.link[1] + '" style="font-size:13px;font-weight:600;color:#B94A3F">' + s.link[0] + "</a>" : "");
      var right = s.value ? '<td align="right" valign="middle" style="padding-left:12px;font-size:' + (s.small ? "14px;font-weight:600" : "18px;font-weight:700;letter-spacing:0.06em") + ';color:#2B211A;white-space:nowrap">' + s.value + "</td>" : "";
      return '<tr><td style="border-top:1px solid #E4DBC9;padding:12px 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>'
        + welCircle(i + 1) + '<td valign="middle">' + left + "</td>" + right + "</tr></table></td></tr>";
    }).join("") + "</table>";
}
// pairs: [[label, value], ...] in a soft box (Wi-Fi).
function welBox(pairs) {
  var pct = Math.floor(100 / pairs.length) + "%";
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#F5EEDF" style="margin-top:18px;background:#F5EEDF;border-radius:12px"><tr>'
    + pairs.map(function (p) {
      return '<td valign="top" width="' + pct + '" style="padding:16px 20px"><p style="margin:0;font-size:12px;color:#736457">' + p[0] + '</p><p style="margin:3px 0 0;font-size:16px;font-weight:700;color:#2B211A;word-break:break-word;overflow-wrap:anywhere">' + p[1] + "</p></td>";
    }).join("") + "</tr></table>";
}
function welDetails(rows) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:12px;border:1px solid #E4DBC9;border-radius:12px"><tr><td style="padding:4px 20px">'
    + '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">'
    + rows.map(function (r, i) {
      var bt = i ? "border-top:1px solid #E4DBC9;" : "";
      return '<tr><td style="' + bt + 'padding:10px 0;font-size:14px;color:#736457">' + r[0] + '</td><td align="right" style="' + bt + 'padding:10px 0 10px 16px;font-size:14px;font-weight:600;color:#2B211A">' + r[1] + "</td></tr>";
    }).join("") + "</table></td></tr></table>";
}
function welTimeline(items) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:14px;border-bottom:1px solid #E4DBC9">'
    + items.map(function (it, i) {
      return '<tr><td style="border-top:1px solid #E4DBC9;padding:14px 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>' + welCircle(i + 1)
        + '<td valign="top"><p style="margin:0;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#736457">' + it[0] + "</p>"
        + '<p style="margin:3px 0 0;font-size:16px;font-weight:600;color:#2B211A">' + it[1] + "</p>"
        + '<p style="margin:3px 0 0;font-size:14px;line-height:1.5;color:#736457">' + it[2] + "</p></td></tr></table></td></tr>";
    }).join("") + "</table>";
}
function welButton(label, url) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px"><tr><td bgcolor="#B94A3F" style="background:#B94A3F;border-radius:999px">'
    + '<a href="' + url + '" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#FFFDF8;text-decoration:none">' + label + "</a></td></tr></table>";
}
// The "get the app" banner. b = {title, text, email (escaped), extra (escaped, optional), phone (image file)}.
function welApp(b) {
  var badge = function (url, file, alt, w) {
    return '<a href="' + url + '" style="text-decoration:none"><img src="' + WEL_IMG + file + '" width="' + w + '" height="40" alt="' + alt + '" style="display:block;border:0;width:' + w + 'px;height:40px;color:#2B211A;font-size:13px;font-weight:600"></a>';
  };
  var left = '<h2 style="margin:0;font-family:' + WEL_SERIF + ';font-size:23px;line-height:1.2;font-weight:600;color:#2B211A">' + b.title + "</h2>"
    + '<p style="margin:8px 0 0;font-size:14px;line-height:1.55;color:#54463B">' + b.text + "</p>"
    + '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px"><tr>'
    + '<td class="wel-badge" style="padding:0 8px 8px 0">' + badge(APP_IOS_URL, "badge-app-store.png", "Download on the App Store", 124) + "</td>"
    + '<td class="wel-badge" style="padding:0 0 8px 0">' + badge(APP_ANDROID_URL, "badge-google-play.png", "Get it on Google Play", 136) + "</td></tr></table>"
    + '<p style="margin:6px 0 0;font-size:13px;line-height:1.5;color:#54463B"><strong style="color:#2B211A">Signing in:</strong> enter ' + b.email
    + " (the email this came to), then the 6-digit code we email you. No password." + (b.extra ? " " + b.extra : "")
    + ' Or use the <a href="' + APP_WEB_URL + '" style="color:#B94A3F">web app</a>.</p>';
  return welRow('<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#F7E3DF" style="background:#F7E3DF;border-radius:14px"><tr>'
    + '<td class="wel-app" valign="top" style="padding:24px 0 24px 24px">' + left + "</td>"
    + '<td class="wel-phone" valign="bottom" width="158" style="width:158px;padding:24px 18px 0 18px"><img src="' + WEL_IMG + b.phone + '" width="140" height="210" alt="The Vanmates app" style="display:block;border:0;width:140px;height:210px"></td>'
    + "</tr></table>", "30px 28px 0");
}
function welSignoff(line, why) {
  return welRow('<p style="margin:0;font-size:15px;line-height:1.55;color:#2B211A">' + (line ? line + "<br>" : "")
      + '<span style="font-family:' + WEL_SERIF + ';font-size:17px;color:#B94A3F;font-weight:600;font-style:italic">— The Vanmates team</span></p>', "28px 36px 0")
    + welRow('<div style="border-top:1px solid #E4DBC9;font-size:0;line-height:0">&nbsp;</div>', "28px 36px 0")
    + welRow('<p style="margin:0;font-size:12px;line-height:1.6;color:#736457">' + (why ? why + "<br>" : "")
      + 'Vanmates Accommodation Inc. &middot; Vancouver, BC &middot; <a href="mailto:hello@vanmates.com" style="color:#736457">hello@vanmates.com</a></p>', "18px 36px 28px");
}
// w = {subject, preheader, hero:{photo,pill,eyebrow,heading,sub}, summary:[[label,big,small]], blocks:[html rows]} (all escaped).
function renderWelcome(w) {
  // The link markers (fillMarked) never belong in the output: values used outside htmlOf (names, building) are
  // stripped here, like htmlOf does for template text.
  return ('<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>' + w.subject + "</title>"
    + "<style>@media only screen and (max-width:520px){.wel-phone{display:none!important;width:0!important;max-height:0!important;overflow:hidden!important}"
    + ".wel-app{padding:22px!important}.wel-pad{padding-left:20px!important;padding-right:20px!important}"
    + ".wel-outer{padding:12px 6px!important}.wel-cell{padding:12px 10px!important}}@media only screen and (max-width:360px){.wel-badge{display:block!important}.wel-app{padding:18px!important}}</style></head>\n"
    + '<body style="margin:0;padding:0;background:#FAF5ED;font-family:' + T.sans + ';color:#2B211A;-webkit-font-smoothing:antialiased">\n'
    + preheader(w.preheader) + "\n"
    + '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#FAF5ED" style="background:#FAF5ED">\n<tr><td class="wel-outer" align="center" style="padding:32px 12px">\n'
    + '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" bgcolor="#FFFDF8" style="max-width:600px;width:100%;background:#FFFDF8;border:1px solid #E4DBC9;border-radius:14px;font-family:' + T.sans + '">\n'
    + welHero(w.hero) + "\n" + welSummary(w.summary) + "\n" + w.blocks.join("\n")
    + "\n</table>\n</td></tr>\n</table>\n</body></html>").replace(MK_RE, "");
}

var WEL_DAY3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var WEL_MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function welShortDate(v) {
  var d = ymdDate(v);
  return d ? WEL_DAY3[d.getUTCDay()] + " " + d.getUTCDate() + " " + WEL_MON3[d.getUTCMonth()] : str(v);
}
// "School" co-brand: roster / partner rows carry the school or agency name; contract (direct) rows never show one.
function welSchool(a) {
  var s = str(a && a.school);
  if (!s || str(a.source) === "contract") return "";
  if (s.toLowerCase() === "kaplan") return "Positively Languages";   // renamed; the stored key stays "Kaplan"
  return s === s.toLowerCase() ? s.replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }) : s;
}
function welRoomCell(a, acc) {
  var unit = str(a.unit), room = acc.room_label || str(a.bed);
  var big = [unit ? "Apt " + unit : "", room && !/^room\b/i.test(room) && !unit ? "Room " + room : room].filter(Boolean).join(" · ");
  return big ? ["Your room", big, acc.bed_type ? acc.bed_type + " bed" : ""] : null;
}
function welMoveCells(a, t, acc) {
  var cells = [];
  if (str(a.arrival_date)) cells.push(["Move-in", welShortDate(a.arrival_date), str(t.checkin_time) ? "from " + str(t.checkin_time) : ""]);
  var room = welRoomCell(a, acc); if (room) cells.push(room);
  if (str(a.checkout_date)) cells.push(["Move-out", welShortDate(a.checkout_date), str(t.checkout_time) ? "by " + str(t.checkout_time) : ""]);
  return cells.map(function (c) { return [escapeHtml(c[0]), escapeHtml(c[1]), escapeHtml(c[2])]; });
}
function welAppText(email, extra) {
  return ["Get the Vanmates app", "App Store: " + APP_IOS_URL, "Google Play: " + APP_ANDROID_URL,
    "Signing in: enter " + email + " (the email this came to), then the 6-digit code we email you. No password." + (extra ? " " + extra : "")
    + " Or use the web app: " + APP_WEB_URL, ""];
}
var WEL_APP_ARRIVAL = { title: "Get the app before you fly", text: "Your codes work offline at the door, and you can message us, report a repair or meet your housemates from day one." };

// The arrival-instructions email in the welcome layout (every value escaped here).
function arrivalWelcomeSpec(arrival, template, access) {
  var a = arrival || {}, t = template || {}, acc = flattenAccess(access);
  var p = arrivalEmailParts(a, t, access);
  var first = firstName(a.student_name);
  var school = welSchool(a);
  var e = escapeHtml;
  var steps = [];
  if (acc.address) steps.push({ label: e(acc.address), strong: true,
    link: ["Open in Maps", e("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(acc.address))] });
  if (acc.buzzer) steps.push({ label: "Buzz the front door", value: e(acc.buzzer) });
  if (acc.house_code) steps.push({ label: "Building door code", value: e(acc.house_code) });
  var aptLabel = (str(a.unit) ? "Apartment " + str(a.unit) + " door code" : "Apartment door code") + (acc.floor ? " · floor " + acc.floor : "");
  if (acc.unit_door_code) steps.push({ label: e(aptLabel), value: e(acc.unit_door_code) });
  else if (acc.floor && str(a.unit)) steps.push({ label: e("Apartment " + str(a.unit) + " · floor " + acc.floor) });
  var room = acc.room_label || str(a.bed);
  if (t.keys_only) steps.push({ label: e("Your bedroom" + (room ? " · " + room : "")), value: e(ARR_KEYS_ONLY), small: true });
  else if (acc.door_code) steps.push({ label: e("Your bedroom door code" + (room ? " · " + room : "")), value: e(acc.door_code) });

  var getIn = welH2("Getting in") + (steps.length ? welSteps(steps) : "");
  var wifi = [];
  if (acc.wifi_name) wifi.push(["Wi-Fi network", e(acc.wifi_name)]);
  if (acc.wifi_password) wifi.push(["Password", e(acc.wifi_password)]);
  if (wifi.length) getIn += welBox(wifi);
  else if (t.wifi_in_unit) getIn += '<p style="margin:16px 0 0;font-size:15px;line-height:1.55;color:#2B211A">The Wi-Fi name and password are posted in your apartment.</p>';
  var notes = p.sections.filter(function (s) { return s.title === "Apartment note" || s.title === "Room note"; });
  var other = p.sections.filter(function (s) { return notes.indexOf(s) < 0; });
  notes.forEach(function (s) { getIn += '<p style="margin:16px 0 0;font-size:15px;line-height:1.55;color:#2B211A">' + sectionHtml(s) + "</p>"; });
  getIn += '<p style="margin:14px 0 0;font-size:14px;line-height:1.55;color:#736457">' + e(ARR_NOTICE) + "</p>";

  var blocks = [];
  if (p.introHtml.length && str(t.intro)) blocks.push(welRow(p.introHtml.map(function (x) { return welP(x); }).join(""), "28px 36px 0"));
  blocks.push(welRow(getIn, (blocks.length ? "16px" : "32px") + " 36px 0"));
  blocks.push(welApp({ title: e(WEL_APP_ARRIVAL.title), text: e(WEL_APP_ARRIVAL.text), email: e(str(a.student_email)), phone: "app-phone-house.jpg" }));
  var before = [];
  if (p.rulesUrl) before.push(welP("Read and accept the house rules. It takes two minutes, and your housemates have done it too.", ";margin:10px 0 0") + welButton(e(ARR_CTA), e(p.rulesUrl)));
  var links = [];
  if (p.videoUrl) links.push('<a href="' + e(p.videoUrl) + '" style="font-weight:600;color:#B94A3F">' + e(ARR_VIDEO) + "</a>");
  if (p.docsUrl) links.push('<a href="' + e(p.docsUrl) + '" style="font-weight:600;color:#B94A3F">Building documents</a>');
  if (links.length) before.push('<p style="margin:14px 0 0;font-size:14px;line-height:1.6">' + links.join(" &middot; ") + "</p>");
  if (before.length) blocks.push(welRow(welH2("Before you arrive") + before.join(""), "30px 36px 0"));
  if (other.length) blocks.push(welRow(welH2("Good to know") + '<div style="margin-top:12px">' + other.map(function (s) { return welP(sectionHtml(s)); }).join("") + "</div>", "28px 36px 0"));
  blocks.push(welSignoff("If anything looks wrong, just reply to this email.", school ? "You&#39;re receiving this because " + e(school) + " booked your stay with Vanmates." : ""));
  return {
    subject: e(p.subject),
    preheader: e("Your check-in details for " + p.building + "."),
    hero: { photo: "welcome-arrival.jpg", pill: school ? e("Your home with " + school) : "", eyebrow: "Arrival instructions",
      heading: "Welcome home" + (first ? ', <span style="font-style:italic;font-weight:500">' + e(first) + "</span>" : "") + ".",
      sub: e("Your room at " + (p.building || "Vanmates") + " is ready. Here is everything you need to get in on your own.") },
    summary: welMoveCells(a, t, acc),
    blocks: blocks
  };
}

/* ---- Helpers ------------------------------------------------------------ */

function escapeHtml(v) {
  if (v === null || v === undefined) return "";
  return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function str(v) { return v === null || v === undefined ? "" : String(v).trim(); }

function titleCase(w) { return w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ""; }

// "Zz Testperson" -> "Zz"; roster style "TESTPERSON, ZZANN MARIE" -> "Zzann"; ALL CAPS is title-cased.
function firstName(name) {
  var s = str(name);
  if (!s) return "";
  if (s.indexOf(",") !== -1) s = str(s.slice(s.indexOf(",") + 1)) || str(s.split(",")[0]);
  var w = s.split(/\s+/)[0] || "";
  return (w === w.toUpperCase() && w !== w.toLowerCase()) ? titleCase(w) : w;
}

// access may be flat {address, house_code, wifi_name, wifi_password, unit_note, door_code, room_label, room_note,
// unit_door_code, buzzer, floor, whatsapp_url, checkin_video_url, contact_url, bed_type}
// or nested {building:{address,house_code,checkin_video_url,contact_url}, unit:{wifi_name,wifi_password,unit_note,
// door_code,buzzer,floor,whatsapp_url}, room:{door_code,room_label,room_note,bed_type}}.
// Two door codes: the room's door_code is the bedroom code (door_code); the unit's door_code (access_units.door_code,
// the apartment / house main door) is unit_door_code. A nested unit's door_code never becomes the bedroom code.
var ACCESS_FIELDS = ["address", "house_code", "wifi_name", "wifi_password", "door_code", "room_label", "unit_note", "room_note",
  "unit_door_code", "buzzer", "floor", "whatsapp_url", "checkin_video_url", "contact_url", "bed_type"];
function accessValue(p, f, isUnit) {
  if (!p || typeof p !== "object") return "";
  if (isUnit && f === "door_code") return "";
  if (isUnit && f === "unit_door_code") return str(p.unit_door_code) || str(p.door_code);
  return str(p[f]);
}
function flattenAccess(access) {
  var a = access || {}, out = {};
  var parts = [a, a.building, a.unit, a.room];
  ACCESS_FIELDS.forEach(function (f) {
    out[f] = "";
    for (var i = 0; i < parts.length; i++) {
      var v = accessValue(parts[i], f, i === 2);
      if (v) { out[f] = v; break; }
    }
  });
  return out;
}

function safeUrl(u) { var s = str(u); return /^https?:\/\//i.test(s) ? s : ""; }

var ARR_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
var ARR_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// 'YYYY-MM-DD' (or ISO) -> Date at UTC midnight, or null.
function ymdDate(v) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(v));
  if (!m) return null;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return isNaN(d.getTime()) ? null : d;
}
function ymd(d) {
  return d.getUTCFullYear() + "-" + ("0" + (d.getUTCMonth() + 1)).slice(-2) + "-" + ("0" + d.getUTCDate()).slice(-2);
}
// "Saturday 3 October 2026"; unparseable input is shown as given.
function longDate(v) {
  var d = ymdDate(v);
  if (!d) return str(v);
  return ARR_DAYS[d.getUTCDay()] + " " + d.getUTCDate() + " " + ARR_MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear();
}

/* ---- Readiness (mirrors SQL view arrivals_v) ----------------------------- */

// missing, in this order: email, door_code (waived when template.keys_only), wifi (network name; waived when
// template.wifi_in_unit: the Wi-Fi is posted in the apartment),
// template (absent or not reviewed), address.
var MISSING_ORDER = ["email", "door_code", "wifi", "template", "address"];
var MISSING_LABEL = { email: "email", door_code: "door code", wifi: "Wi-Fi", template: "template not reviewed", address: "address" };
function missingLabel(k) { return MISSING_LABEL[k] || String(k); }

function readiness(arrival, template, access) {
  var a = arrival || {}, t = template || null, acc = flattenAccess(access);
  var missing = [];
  if (!str(a.student_email)) missing.push("email");
  if (!(t && t.keys_only) && !acc.door_code) missing.push("door_code");
  if (!(t && t.wifi_in_unit) && !acc.wifi_name) missing.push("wifi");
  if (!(t && t.reviewed)) missing.push("template");
  if (!acc.address) missing.push("address");
  return { ready: missing.length === 0, missing: missing };
}

/* ---- Email --------------------------------------------------------------- */

var ARR_NOTICE = "Please don't share your access codes with anyone. If you have trouble getting in, message our team.";
var ARR_KEYS_ONLY = "Use your key/FOB";
var ARR_CTA = "Read & accept the house rules";
var ARR_VIDEO = "Watch the check-in video";

// Placeholders in template text: {first_name} {building} {unit} {room} {address} {move_in} {move_out} {lease_type}
// {booking_ref} {whatsapp_url} {contact_url}. A placeholder the vars don't carry (any other {word}) is left as written.
// fill() works on plain text; HTML is escaped afterwards. fillMarked() also wraps a value that is a whole http(s) URL
// in two private-use characters, so the HTML part (htmlOf) can make exactly that value a link while the plain part
// (plainOf) prints it as is. Those characters are stripped from every input first, so only fillMarked can place them.
var MK_A = "\uE000", MK_B = "\uE001", MK_RE = /[\uE000\uE001]/g;
function fillWith(text, vars, mark) {
  return String(text || "").replace(MK_RE, "").replace(/\{([a-z_]+)\}/g, function (m, k) {
    if (!vars || !Object.prototype.hasOwnProperty.call(vars, k) || vars[k] === null || vars[k] === undefined) return m;
    var v = String(vars[k]).replace(MK_RE, "");
    return mark && /^https?:\/\/\S+$/i.test(v) ? MK_A + v + MK_B : v;
  });
}
function fill(text, vars) { return fillWith(text, vars, false); }
function fillMarked(text, vars) { return fillWith(text, vars, true); }
function plainOf(s) { return String(s || "").replace(MK_RE, ""); }
function mkLink(u) { return '<a href="' + u + '" style="color:' + T.red + '">' + u + "</a>"; }
function htmlOf(s) {
  return nl2br(escapeHtml(s)).replace(/\uE000([^\uE000\uE001]*)\uE001/g, function (_, u) {
    return /^https?:\/\/\S+$/i.test(u) ? mkLink(u) : u;
  }).replace(MK_RE, "");
}
// The placeholder values for one arrival-like row (any of the message views); acc = flattenAccess(...).
// No code or Wi-Fi value is ever a placeholder.
function fillVars(a, building, acc) {
  return {
    first_name: firstName(a.student_name) || "there", building: building, unit: str(a.unit),
    room: acc.room_label || str(a.bed), address: acc.address,
    move_in: str(a.arrival_date) ? longDate(a.arrival_date) : "", move_out: str(a.checkout_date) ? longDate(a.checkout_date) : "",
    lease_type: str(a.lease_type), booking_ref: str(a.booking_ref),
    whatsapp_url: acc.whatsapp_url, contact_url: acc.contact_url
  };
}
// marked = fillMarked output (or plain text): -> { title, text (plain), html (escaped, line breaks, links) }.
function mkSection(title, marked) { return { title: title, text: plainOf(marked), html: htmlOf(marked) }; }
function paras(text) {
  return String(text || "").replace(/\r\n/g, "\n").split(/\n\s*\n/).map(str).filter(Boolean);
}
function nl2br(escaped) { return escaped.replace(/\n/g, "<br>"); }
function sectionHtml(s) {
  var title = s.title ? "<strong>" + escapeHtml(s.title) + "</strong>" : "";
  return title && s.html ? title + "<br>" + s.html : title + s.html;
}

// The plain (unescaped) content of one arrival email (plus the HTML of the template text: introHtml, sections[].html).
// Both the HTML spec and the text part come from it.
function arrivalEmailParts(arrival, template, access) {
  var a = arrival || {}, t = template || {}, acc = flattenAccess(access);
  var building = str(a.building) || str(t.building);
  var vars = fillVars(a, building, acc);
  var intro = paras(fillMarked(str(t.intro) ? t.intro : "Hi {first_name}, welcome to Vanmates! Here is everything you need for your arrival at {building}.", vars));

  var checkin = a.arrival_date ? longDate(a.arrival_date) + (str(t.checkin_time) ? ", from " + str(t.checkin_time) : "") : "";
  var checkout = a.checkout_date ? longDate(a.checkout_date) + (str(t.checkout_time) ? ", by " + str(t.checkout_time) : "") : "";
  // Zoho's self check-in step order: the street, the buzzer, the floor, the apartment and its door, the building
  // code, the room and its door, then the Wi-Fi.
  var rows = [
    ["Address", acc.address],
    ["Check-in", checkin],
    ["Check-out", checkout],
    ["Buzzer", acc.buzzer],
    ["Floor", acc.floor],
    ["Apartment", str(a.unit)],
    ["Apartment door code", acc.unit_door_code],
    ["House code", acc.house_code],
    ["Room", acc.room_label || str(a.bed)],
    ["Bedroom door code", t.keys_only ? ARR_KEYS_ONLY : acc.door_code],
    ["Wi-Fi network", acc.wifi_name],
    ["Wi-Fi password", acc.wifi_password]
  ].filter(function (r) { return r[1]; });

  // Per-apartment / per-room notes (access_units.unit_note, access_rooms.room_note) open the body, before the
  // building template's shared content. Notes are data, not template text: no placeholders.
  var sections = [];
  if (acc.unit_note) sections.push(mkSection("Apartment note", plainOf(acc.unit_note)));
  if (acc.room_note) sections.push(mkSection("Room note", plainOf(acc.room_note)));
  if (str(t.checkin_text)) sections.push(mkSection("Checking in", fillMarked(String(t.checkin_text).trim(), vars)));
  (Array.isArray(t.sections) ? t.sections : []).forEach(function (s) {
    if (s && (str(s.title) || str(s.text))) sections.push(mkSection(str(s.title), fillMarked(String(s.text || "").trim(), vars)));
  });

  var subject = fill(str(t.subject) || "Welcome to {building}: your check-in details", vars);
  return {
    subject: subject, building: building, intro: intro.map(plainOf), introHtml: intro.map(htmlOf), rows: rows, sections: sections,
    videoUrl: safeUrl(acc.checkin_video_url), rulesUrl: safeUrl(t.rules_url), docsUrl: safeUrl(t.docs_url)
  };
}

// The renderEmail spec (every value HTML-escaped).
function arrivalEmailSpec(arrival, template, access) {
  var p = arrivalEmailParts(arrival, template, access);
  var body = p.sections.map(sectionHtml);
  // The check-in video goes after the notes, right before the template's "Checking in" text.
  if (p.videoUrl) {
    var notes = p.sections.filter(function (s) { return s.title === "Apartment note" || s.title === "Room note"; }).length;
    body.splice(notes, 0, escapeHtml(ARR_VIDEO) + ": " + mkLink(escapeHtml(p.videoUrl)));
  }
  var spec = {
    subject: escapeHtml(p.subject),
    preheader: escapeHtml("Your check-in details for " + p.building + "."),
    chip: { tone: "brand", label: "Arrival details" },
    heading: "Welcome to *" + escapeHtml(p.building).replace(/\*/g, "&#42;") + "*",
    intro: p.introHtml,
    rows: p.rows.map(function (r) { return [escapeHtml(r[0]), escapeHtml(r[1])]; }),
    body: body,
    notice: { tone: "warn", text: escapeHtml(ARR_NOTICE) }
  };
  if (p.docsUrl) {
    var u = escapeHtml(p.docsUrl);
    spec.body.push('Building documents: <a href="' + u + '" style="color:' + T.red + '">' + u + "</a>");
  }
  if (p.rulesUrl) spec.cta = { label: escapeHtml(ARR_CTA), url: escapeHtml(p.rulesUrl) };
  return spec;
}

function arrivalEmailText(p, email) {
  var out = ["Welcome to " + p.building, ""];
  p.intro.forEach(function (x) { out.push(x, ""); });
  p.rows.forEach(function (r) { out.push(r[0] + ": " + r[1]); });
  out.push("");
  var notes = p.sections.filter(function (s) { return s.title === "Apartment note" || s.title === "Room note"; }).length;
  p.sections.forEach(function (s, i) {
    if (i === notes && p.videoUrl) out.push(ARR_VIDEO + ": " + p.videoUrl, "");
    out.push((s.title ? s.title + "\n" : "") + s.text, "");
  });
  if (p.videoUrl && notes >= p.sections.length) out.push(ARR_VIDEO + ": " + p.videoUrl, "");
  if (p.docsUrl) out.push("Building documents: " + p.docsUrl, "");
  out.push(ARR_NOTICE, "");
  if (p.rulesUrl) out.push(ARR_CTA + ": " + p.rulesUrl, "");
  out = out.concat(welAppText(email));
  out.push("If anything looks wrong, just reply to this email.", "— The Vanmates team");
  return out.join("\n");
}

// -> { subject, html, text }. opts.pixelBase (e.g. https://…/webhook/arrivals-open) adds the open pixel.
function buildArrivalEmail(arrival, template, access, opts) {
  var a = arrival || {}, o = opts || {};
  var p = arrivalEmailParts(a, template, access);
  var html = renderWelcome(arrivalWelcomeSpec(a, template, access));
  var base = str(o.pixelBase).replace(/\/+$/, "");
  var token = str(a.open_token);
  if (base && token) {
    var src = escapeHtml(base + "/" + encodeURIComponent(token) + ".gif");
    var k = html.lastIndexOf("</body>");
    html = html.slice(0, k) + '<img src="' + src + '" width="1" height="1" alt="" style="display:block;border:0">\n' + html.slice(k);
  }
  return { subject: p.subject, html: html, text: arrivalEmailText(p, str(a.student_email)) };
}

/* ---- Week picker (Tue-Mon window around the weekend, labelled by its Saturday) --- */

var ARR_MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var ARR_DAY3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function addDays(d, n) { return new Date(d.getTime() + n * 86400000); }
function dayMon(d) { return ARR_DAY3[d.getUTCDay()] + " " + d.getUTCDate() + " " + ARR_MON3[d.getUTCMonth()]; }
// The window is Saturday - 4 (Tue) .. Saturday + 2 (Mon), so every day belongs to exactly one weekend
// (the same one weekendOf picks, and the same Saturday the SQL series_key uses).
function weekendFromSaturday(sat) {
  var start = addDays(sat, -4), end = addDays(sat, 2);
  var title = "Weekend of " + dayMon(sat), range = dayMon(start) + " \u2013 " + dayMon(end);
  return { saturday: ymd(sat), start: ymd(start), end: ymd(end), title: title, range: range, label: title + " (" + range + ")" };
}
// date: 'YYYY-MM-DD' or Date (local calendar date). Fri-Mon belong to their own weekend; Tue-Thu roll
// forward to the coming one. Default view = weekendOf(new Date()).
function weekendOf(date) {
  var d = date instanceof Date ? new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) : ymdDate(date);
  if (!d) return null;
  var dow = d.getUTCDay(); // 0 Sun .. 6 Sat
  var back = { 5: -1, 6: 0, 0: 1, 1: 2 }[dow];
  var sat = back !== undefined ? addDays(d, -back) : addDays(d, 6 - dow);
  return weekendFromSaturday(sat);
}
function shiftWeekend(wk, n) { return weekendFromSaturday(addDays(ymdDate(wk.saturday), 7 * (n || 0))); }
function inWeekend(arrival, wk) {
  var d = str(arrival && arrival.arrival_date).slice(0, 10);
  return !!d && !!wk && d >= wk.start && d <= wk.end;
}

/* ---- Grouping, counts, chips -------------------------------------------- */

function cmpNat(x, y) { return String(x || "").localeCompare(String(y || ""), "en", { numeric: true, sensitivity: "base" }); }

// -> [{ building, city, arrivals:[...] }], buildings A-Z, arrivals by date, unit, bed, name.
function groupByBuilding(arrivals) {
  var map = {}, order = [];
  (arrivals || []).forEach(function (a) {
    var b = str(a.building) || "(no building)";
    if (!map[b]) { map[b] = { building: b, city: str(a.city), arrivals: [] }; order.push(b); }
    map[b].arrivals.push(a);
  });
  order.sort(function (x, y) {
    if (x === "(no building)") return 1;
    if (y === "(no building)") return -1;
    return cmpNat(x, y);
  });
  return order.map(function (b) {
    var g = map[b];
    g.arrivals.sort(function (x, y) {
      return cmpNat(x.arrival_date, y.arrival_date) || cmpNat(x.unit, y.unit) || cmpNat(x.bed, y.bed) || cmpNat(x.student_name, y.student_name);
    });
    return g;
  });
}

// arriving excludes cancelled; sent counts everything sent (opened included); opened is a subset of sent.
function counts(arrivals) {
  var c = { arriving: 0, ready: 0, missing: 0, sent: 0, opened: 0, failed: 0 };
  (arrivals || []).forEach(function (a) {
    if (a.status === "cancelled") return;
    c.arriving++;
    if (a.status === "ready") c.ready++;
    else if (a.status === "missing") c.missing++;
    else if (a.status === "failed") c.failed++;
    else if (a.status === "sent") { c.sent++; if (a.opened_at) c.opened++; }
  });
  return c;
}

// "Send all ready": ready rows still on the latest roster (a dropped one is sent one at a time, on purpose).
function batchReady(arrivals) {
  return (arrivals || []).filter(function (a) { return a && a.status === "ready" && !a.not_in_latest_roster; });
}

function statusChip(a) {
  a = a || {};
  var s = a.status;
  if (s === "cancelled") return { cls: "cancelled", label: "Cancelled" };
  if (a.not_in_latest_roster && s !== "handled") return { cls: "dropped", label: "Not in latest roster" };
  if (a.changed_after_send) return { cls: "changed", label: "Changed after send" };
  if (s === "sent") return a.opened_at ? { cls: "opened", label: "Opened" } : { cls: "sent", label: "Sent" };
  if (s === "ready") return { cls: "ready", label: "Ready" };
  if (s === "failed") return { cls: "failed", label: "Failed" };
  if (s === "handled") return { cls: "handled", label: "Handled" };
  if (s === "missing") {
    var m = Array.isArray(a.missing) ? a.missing : [];
    return { cls: "missing", label: m.length ? "Missing: " + m.map(missingLabel).join(", ") : "Missing info" };
  }
  return { cls: "missing", label: String(s || "Unknown") };
}
/* ARR-CORE-END */
/* CO-CORE-START */
/* ---- Check-out email (automatic move-out message) -------------------------
   Pasted by the n8n check-out workflow right AFTER the ARR-CORE paste: it reuses
   renderEmail, T, escapeHtml, str, firstName, ymdDate, fill, paras, nl2br and the
   day/month names from there. Input is one checkout_messages_v row (SQL
   moveout-messages-2026-10-02.sql). Tested by test/moveout-email.test.js. */

var CO_MISSING_ORDER = ["email", "checkout_date", "template"];
var CO_MISSING_LABEL = { email: "email", checkout_date: "move-out date", template: "check-out template not reviewed" };
function checkoutMissingLabel(k) { return CO_MISSING_LABEL[k] || String(k); }

// Mirrors SQL _checkout_missing: email, checkout_date, template (absent or not reviewed).
function checkoutReadiness(row) {
  var r = row || {}, missing = [];
  if (!str(r.student_email)) missing.push("email");
  if (!str(r.checkout_date)) missing.push("checkout_date");
  if (!(r.template_reviewed === true || r.template_reviewed === "true")) missing.push("template");
  return { ready: missing.length === 0, missing: missing };
}

var CO_SUBJECT = "Check-Out Info | {building}";
var CO_TIME = "10:00 am";
var CO_SIGNOFF = "Best regards, Customer Care Team";

// "Saturday, 19 September 2026 — before 10:00 am"
function checkoutWhen(date, time) {
  var d = ymdDate(date);
  if (!d) return "";
  return ARR_DAYS[d.getUTCDay()] + ", " + d.getUTCDate() + " " + ARR_MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear() +
    " — before " + (str(time) || CO_TIME);
}

// The plain (unescaped) content of one check-out email.
function checkoutEmailParts(row) {
  var r = row || {};
  var building = str(r.building);
  var vars = fillVars(r, building, flattenAccess(r));
  var intro = ["Hi " + vars.first_name + ","].concat(paras(fill(r.intro, vars)));
  var room = str(r.room_label) || str(r.bed);
  var rows = [
    ["Move-out date and time", checkoutWhen(r.checkout_date, r.checkout_time)],
    ["Building", building],
    ["Unit / room", [str(r.unit), room].filter(Boolean).join(" / ")]
  ].filter(function (x) { return x[1]; });
  var sections = [];
  (Array.isArray(r.sections) ? r.sections : []).forEach(function (s) {
    if (s && (str(s.title) || str(s.text))) sections.push({ title: str(s.title), text: fill(String(s.text || "").trim(), vars) });
  });
  if (str(r.keys_text)) sections.splice(Math.min(1, sections.length), 0, { title: "Returning keys", text: fill(String(r.keys_text).trim(), vars) });
  var subject = fill(str(r.override_subject) || str(r.subject) || CO_SUBJECT, vars);
  return {
    subject: subject, building: building, intro: intro, rows: rows, sections: sections,
    note: fill(str(r.override_note), vars), closing: paras(fill(r.closing, vars))
  };
}

// The renderEmail spec (every value HTML-escaped).
function checkoutEmailSpec(row) {
  var p = checkoutEmailParts(row);
  var body = p.sections.map(function (s) {
    var title = s.title ? "<strong>" + escapeHtml(s.title) + "</strong>" : "";
    var text = nl2br(escapeHtml(s.text));
    return title && text ? title + "<br>" + text : title + text;
  });
  if (p.note) body.push('<span style="display:block;border-left:3px solid ' + T.red + ';padding:2px 0 2px 14px">' + nl2br(escapeHtml(p.note)) + "</span>");
  p.closing.forEach(function (c) { body.push(nl2br(escapeHtml(c))); });
  return {
    subject: escapeHtml(p.subject),
    preheader: escapeHtml("Your check-out details for " + p.building + "."),
    chip: { tone: "brand", label: "Departure details" },
    heading: "Your *departure* instructions",
    intro: p.intro.map(function (x) { return nl2br(escapeHtml(x)); }),
    rows: p.rows.map(function (x) { return [escapeHtml(x[0]), escapeHtml(x[1])]; }),
    body: body,
    signoff: { lead: escapeHtml(CO_SIGNOFF) }
  };
}

function checkoutEmailText(p) {
  var out = ["Your departure instructions", ""];
  p.intro.forEach(function (x) { out.push(x, ""); });
  p.rows.forEach(function (x) { out.push(x[0] + ": " + x[1]); });
  out.push("");
  p.sections.forEach(function (s) { out.push((s.title ? s.title + "\n" : "") + s.text, ""); });
  if (p.note) out.push(p.note, "");
  p.closing.forEach(function (c) { out.push(c, ""); });
  out.push(CO_SIGNOFF, "— The Vanmates team");
  return out.join("\n");
}

// row = one checkout_messages_v row -> { subject, html, text }. opts.pixelBase (e.g. https://…/webhook/checkout-open)
// adds the open pixel <pixelBase>/<open_token>.gif, exactly like the check-in email.
function buildCheckoutEmail(row, opts) {
  var r = row || {}, o = opts || {};
  var p = checkoutEmailParts(r);
  var html = renderEmail(checkoutEmailSpec(r));
  var base = str(o.pixelBase).replace(/\/+$/, "");
  var token = str(r.open_token);
  if (base && token) {
    var src = escapeHtml(base + "/" + encodeURIComponent(token) + ".gif");
    var k = html.lastIndexOf("</body>");
    html = html.slice(0, k) + '<img src="' + src + '" width="1" height="1" alt="" style="display:block;border:0">\n' + html.slice(k);
  }
  return { subject: p.subject, html: html, text: checkoutEmailText(p) };
}
/* CO-CORE-END */
/* FU-CORE-START */
/* ---- Follow-up email (scheduled after-hours check-in update) --------------
   Pasted by the n8n follow-up workflow right AFTER the ARR-CORE paste: it reuses
   renderEmail, T, escapeHtml, str, firstName, safeUrl, fill, paras, nl2br,
   ARR_NOTICE, ARR_KEYS_ONLY and ARR_CTA from there. Input is one
   followup_messages_v row (SQL checkin-followups-2026-10-04.sql). The secret
   (e.g. the lockbox code) is never printed: only a time-limited link to it.
   Tested by test/followup-email.test.js. */

var FU_MISSING_ORDER = ["email", "template", "disabled", "secret"];
var FU_MISSING_LABEL = { email: "email", template: "follow-up not reviewed", disabled: "follow-up is off", secret: "code not set" };
function followupMissingLabel(k, row) {
  if (k === "secret" && row && str(row.secret_label)) return str(row.secret_label).toLowerCase() + " not set";
  return FU_MISSING_LABEL[k] || String(k);
}

function fuTrue(v) { return v === true || v === "true"; }

// Mirrors SQL _followup_missing: email, template (not reviewed), disabled (rule off), secret (label without a value;
// the view carries secret_set, never the value).
function followupReadiness(row) {
  var r = row || {}, missing = [];
  if (!str(r.student_email)) missing.push("email");
  if (!fuTrue(r.template_reviewed)) missing.push("template");
  if (!fuTrue(r.followup_enabled)) missing.push("disabled");
  if (str(r.secret_label) && !fuTrue(r.secret_set)) missing.push("secret");
  return { ready: missing.length === 0, missing: missing };
}

var FU_CHIP = "Check-in update";

// "After-hours check-in" -> "After-hours *check-in*" (the last word is the italic red clause). Escaped; an asterisk
// in the name can't open an emphasis.
function followupHeading(name) {
  var s = escapeHtml(str(name)).replace(/\*/g, "&#42;");
  if (!s) return "Check-in *update*";
  var k = s.lastIndexOf(" ");
  return k < 0 ? "*" + s + "*" : s.slice(0, k) + " *" + s.slice(k + 1) + "*";
}

// The plain (unescaped) content of one follow-up email. opts.secretBase: the n8n page that shows the secret.
function followupEmailParts(row, opts) {
  var r = row || {}, o = opts || {};
  var building = str(r.building);
  var name = str(r.followup_name);
  var vars = fillVars(r, building, flattenAccess(r));
  var intro = ["Hi " + vars.first_name + ","].concat(paras(fillMarked(r.intro, vars)));
  var rows = [];
  if (fuTrue(r.show_codes)) {
    rows = [
      ["Address", str(r.address)],
      ["Apartment", str(r.unit)],
      ["Room", str(r.room_label) || str(r.bed)],
      ["Bedroom door code", fuTrue(r.keys_only) ? ARR_KEYS_ONLY : str(r.door_code)],
      ["House code", str(r.house_code)],
      ["Wi-Fi network", str(r.wifi_name)],
      ["Wi-Fi password", str(r.wifi_password)]
    ].filter(function (x) { return x[1]; });
  }
  var sections = [];
  (Array.isArray(r.sections) ? r.sections : []).forEach(function (s) {
    if (s && (str(s.title) || str(s.text))) sections.push(mkSection(str(s.title), fillMarked(String(s.text || "").trim(), vars)));
  });
  var label = str(r.secret_label);
  var base = str(o.secretBase).replace(/\/+$/, "");
  var token = str(r.secret_token);
  var secretUrl = label && base && token ? base + "/" + encodeURIComponent(token) : "";
  var hours = parseInt(r.secret_valid_hours, 10);
  if (!(hours > 0)) hours = 24;
  var subject = fill(str(r.subject), vars) || ((name || "Check-in update") + " | " + building);
  return {
    subject: subject, name: name || "Check-in update", building: building, intro: intro.map(plainOf), introHtml: intro.map(htmlOf),
    rows: rows, sections: sections,
    rulesUrl: safeUrl(r.rules_url), docsUrl: safeUrl(r.docs_url),
    secretLabel: label, secretUrl: secretUrl,
    secretCta: secretUrl ? "Show my " + label.toLowerCase() : "",
    secretNote: secretUrl ? "This link works for " + hours + (hours === 1 ? " hour" : " hours") + " from this email." : ""
  };
}

function fuLink(label, url) {
  var u = escapeHtml(url);
  return escapeHtml(label) + ': <a href="' + u + '" style="color:' + T.red + '">' + u + "</a>";
}

// The renderEmail spec (every value HTML-escaped).
function followupEmailSpec(row, opts) {
  var p = followupEmailParts(row, opts);
  var body = p.sections.map(sectionHtml);
  if (p.docsUrl) body.push(fuLink("Building documents", p.docsUrl));
  var spec = {
    subject: escapeHtml(p.subject),
    preheader: escapeHtml(p.name + " for " + p.building + "."),
    chip: { tone: "brand", label: FU_CHIP },
    heading: followupHeading(p.name),
    intro: p.introHtml,
    rows: p.rows.map(function (x) { return [escapeHtml(x[0]), escapeHtml(x[1])]; }),
    body: body
  };
  if (p.rows.length || p.secretUrl) spec.notice = { tone: "warn", text: escapeHtml(ARR_NOTICE) };
  if (p.secretUrl) {
    spec.cta = { label: escapeHtml(p.secretCta), url: escapeHtml(p.secretUrl) };
    spec.footnote = escapeHtml(p.secretNote);
    if (p.rulesUrl) body.push(fuLink("House rules", p.rulesUrl));
  } else if (p.rulesUrl) {
    spec.cta = { label: escapeHtml(ARR_CTA), url: escapeHtml(p.rulesUrl) };
  }
  return spec;
}

function followupEmailText(p) {
  var out = [p.name, ""];
  p.intro.forEach(function (x) { out.push(x, ""); });
  if (p.rows.length) {
    p.rows.forEach(function (x) { out.push(x[0] + ": " + x[1]); });
    out.push("");
  }
  p.sections.forEach(function (s) { out.push((s.title ? s.title + "\n" : "") + s.text, ""); });
  if (p.docsUrl) out.push("Building documents: " + p.docsUrl, "");
  if (p.rows.length || p.secretUrl) out.push(ARR_NOTICE, "");
  if (p.secretUrl) {
    out.push(p.secretCta + ": " + p.secretUrl + "\n" + p.secretNote, "");
    if (p.rulesUrl) out.push("House rules: " + p.rulesUrl, "");
  } else if (p.rulesUrl) {
    out.push(ARR_CTA + ": " + p.rulesUrl, "");
  }
  out.push("If anything looks wrong, just reply to this email.", "— The Vanmates team");
  return out.join("\n");
}

// row = one followup_messages_v row -> { subject, html, text, secretUrl }. opts.pixelBase (…/webhook/followup-open) adds
// the open pixel <pixelBase>/<open_token>.gif; opts.secretBase (…/webhook/followup-code) builds the secret link
// <secretBase>/<secret_token>. secretUrl is '' when the rule has a secret label but no link could be built — the
// sender must not send such an email.
function buildFollowupEmail(row, opts) {
  var r = row || {}, o = opts || {};
  var p = followupEmailParts(r, o);
  var html = renderEmail(followupEmailSpec(r, o));
  var base = str(o.pixelBase).replace(/\/+$/, "");
  var token = str(r.open_token);
  if (base && token) {
    var src = escapeHtml(base + "/" + encodeURIComponent(token) + ".gif");
    var k = html.lastIndexOf("</body>");
    html = html.slice(0, k) + '<img src="' + src + '" width="1" height="1" alt="" style="display:block;border:0">\n' + html.slice(k);
  }
  return { subject: p.subject, html: html, text: followupEmailText(p), secretUrl: p.secretUrl };
}
/* FU-CORE-END */
/* BK-CORE-START */
/* ---- Booking / room-change confirmation email -----------------------------
   Built on top of the ARR-CORE paste alone (renderEmail, T, escapeHtml, str, safeUrl, flattenAccess, longDate,
   fill, fillMarked, fillVars, mkSection, sectionHtml, paras, plainOf, htmlOf), so a future n8n sender can paste
   ARR-CORE + BK-CORE like the follow-up and check-out senders do. template = one booking_templates row
   {building, kind: 'booking' | 'room_change', subject, intro, sections:[{title,text}], closing, reviewed}.
   Never a door code, house code or Wi-Fi value: those rows do not exist here and no placeholder carries them.
   Tested by test/arrivals-email.test.js. */

var BK_MISSING_ORDER = ["email", "room", "move_in", "template"];
var BK_MISSING_LABEL = { email: "email", room: "room", move_in: "move-in date", template: "template not reviewed" };
function bookingMissingLabel(k) { return BK_MISSING_LABEL[k] || String(k); }

// missing, in this order: email, room (room label or roster bed), move_in (arrival_date), template (absent or not reviewed).
function bookingReadiness(arrival, template, access) {
  var a = arrival || {}, t = template || null, acc = flattenAccess(access), missing = [];
  if (!str(a.student_email)) missing.push("email");
  if (!(acc.room_label || str(a.bed))) missing.push("room");
  if (!str(a.arrival_date)) missing.push("move_in");
  if (!(t && t.reviewed)) missing.push("template");
  return { ready: missing.length === 0, missing: missing };
}

var BK_KIND = {
  booking: {
    subject: "Welcome to your new home!", chip: "Booking confirmed", heading: "Welcome to",
    intro: "Hi {first_name}, thank you for booking. Your accommodation at {building} is now confirmed.",
    preheader: "Your booking at {building} is confirmed."
  },
  room_change: {
    subject: "Your booking is confirmed!", chip: "Room change confirmed", heading: "Your new room at",
    intro: "Hi {first_name}, your room change is now confirmed.",
    preheader: "Your room change at {building} is confirmed."
  }
};
function bookingKind(template) { return template && template.kind === "room_change" ? "room_change" : "booking"; }

// The plain (unescaped) content of one booking / room-change email (plus the HTML of the template text).
function bookingEmailParts(arrival, template, access) {
  var a = arrival || {}, t = template || {}, acc = flattenAccess(access);
  var kind = bookingKind(t), K = BK_KIND[kind];
  var building = str(a.building) || str(t.building);
  var vars = fillVars(a, building, acc);
  var intro = paras(fillMarked(str(t.intro) ? t.intro : K.intro, vars));
  var rows = [
    ["Building", building],
    ["Address", acc.address],
    ["Apartment", str(a.unit)],
    ["Room", acc.room_label || str(a.bed)],
    ["Bed", acc.bed_type],
    ["Move-in", str(a.arrival_date) ? longDate(a.arrival_date) : ""],
    ["Move-out", str(a.checkout_date) ? longDate(a.checkout_date) : ""],
    ["Lease type", str(a.lease_type)],
    ["Booking reference", str(a.booking_ref)]
  ].filter(function (r) { return r[1]; });
  var sections = [];
  (Array.isArray(t.sections) ? t.sections : []).forEach(function (s) {
    if (s && (str(s.title) || str(s.text))) sections.push(mkSection(str(s.title), fillMarked(String(s.text || "").trim(), vars)));
  });
  var closing = paras(fillMarked(t.closing, vars));
  return {
    kind: kind, subject: fill(str(t.subject) || K.subject, vars), building: building,
    title: K.heading + " " + (building || "your new home"),
    preheader: fill(K.preheader, { building: building || "Vanmates" }),
    intro: intro.map(plainOf), introHtml: intro.map(htmlOf), rows: rows, sections: sections,
    closing: closing.map(plainOf), closingHtml: closing.map(htmlOf)
  };
}

// The renderEmail spec (every value HTML-escaped).
function bookingEmailSpec(arrival, template, access) {
  var p = bookingEmailParts(arrival, template, access), K = BK_KIND[p.kind];
  return {
    subject: escapeHtml(p.subject),
    preheader: escapeHtml(p.preheader),
    chip: { tone: "brand", label: K.chip },
    heading: K.heading + " *" + (escapeHtml(p.building).replace(/\*/g, "&#42;") || "your new home") + "*",
    intro: p.introHtml,
    rows: p.rows.map(function (r) { return [escapeHtml(r[0]), escapeHtml(r[1])]; }),
    body: p.sections.map(sectionHtml).concat(p.closingHtml)
  };
}

function bookingEmailText(p, email) {
  var out = [p.title, ""];
  p.intro.forEach(function (x) { out.push(x, ""); });
  p.rows.forEach(function (r) { out.push(r[0] + ": " + r[1]); });
  out.push("");
  p.sections.forEach(function (s) { out.push((s.title ? s.title + "\n" : "") + s.text, ""); });
  p.closing.forEach(function (c) { out.push(c, ""); });
  out = out.concat(welAppText(email, p.kind === "booking" ? BK_APP_EXTRA : ""));
  out.push("If anything looks wrong, just reply to this email.", "— The Vanmates team");
  return out.join("\n");
}

// The template one message is sent with: CS's per-message overrides (stay_messages.override_subject / override_note,
// booking_message_override) on top of the building's booking template. The n8n sender and the portal preview both
// call this, so the preview is the email that goes out. A non-blank override_subject replaces the subject (its
// placeholders are filled like the template's); a non-blank override_note is one extra untitled section after the
// template sections, before the closing. Blank overrides change nothing. Never mutates its inputs.
function bookingTemplateWithOverrides(template, row) {
  var t = template && typeof template === "object" ? template : {}, r = row || {};
  var sections = (Array.isArray(t.sections) ? t.sections : []).slice();
  var note = str(r.override_note);
  if (note) sections.push({ title: "", text: note });
  return { building: t.building, kind: t.kind, subject: str(r.override_subject) || t.subject, intro: t.intro, sections: sections,
    closing: t.closing, reviewed: t.reviewed };
}

// The booking / room-change email in the welcome layout (ARR-CORE renderWelcome; every value escaped here).
var BK_APP_EXTRA = "Your door codes appear here 7 days before move-in.";
function bookingWelcomeSpec(arrival, template, access) {
  var a = arrival || {}, t = template || {}, acc = flattenAccess(access), e = escapeHtml;
  var p = bookingEmailParts(a, t, access), first = firstName(a.student_name), isBooking = p.kind === "booking";
  var nameHtml = first ? '<span style="font-style:italic;font-weight:500">' + e(first) + "</span>" : "";
  var blocks = [];
  if (p.introHtml.length && str(t.intro)) blocks.push(welRow(p.introHtml.map(function (x) { return welP(x); }).join(""), "28px 36px 0"));
  blocks.push(welApp({ title: "Your home, in the Vanmates app",
    text: "Pay rent by card, report a repair, chat with your housemates and message us in your language.",
    email: e(str(a.student_email)), extra: isBooking ? e(BK_APP_EXTRA) : "", phone: "app-phone-home.jpg" }));
  var rows = [["Building", p.building], ["Address", acc.address], ["Lease type", str(a.lease_type)], ["Booking reference", str(a.booking_ref)]]
    .filter(function (r) { return r[1]; }).map(function (r) { return [e(r[0]), e(r[1])]; });
  if (rows.length) blocks.push(welRow(welH2(isBooking ? "Your booking" : "Your new room") + welDetails(rows), "30px 36px 0"));
  if (isBooking) blocks.push(welRow(welH2("What happens next") + welTimeline([
    ["Today", "Your booking is confirmed", "You&#39;re all set for now."],
    ["Up to 7 days before move-in", "Arrival instructions", "Address, door codes and Wi-Fi, by email and in the app."],
    [str(a.arrival_date) ? e(welShortDate(a.arrival_date)) : "Move-in day", "Move-in day reminder", "A short message with your codes at 9:00 a.m."]
  ]), "30px 36px 0"));
  var more = p.sections.map(function (s) { return welP(sectionHtml(s)); }).concat(p.closingHtml.map(function (x) { return welP(x); }));
  if (more.length) blocks.push(welRow(welH2("Good to know") + '<div style="margin-top:12px">' + more.join("") + "</div>", "28px 36px 0"));
  blocks.push(welSignoff("Questions before you arrive? Just reply to this email.", ""));
  return {
    subject: e(p.subject),
    preheader: e(p.preheader),
    hero: { photo: "welcome-booking.jpg", pill: "", eyebrow: isBooking ? "Booking confirmed" : "Room change confirmed",
      heading: isBooking ? "Welcome to your new home" + (nameHtml ? ", " + nameHtml : "") + "." : "Your new room" + (nameHtml ? ", " + nameHtml : "") + ".",
      sub: e(p.building ? "Your room at " + p.building + " is yours from " + (str(a.arrival_date) ? longDate(a.arrival_date) : "your move-in date") + "." : "Your room is confirmed.") },
    summary: welMoveCells(a, {}, acc),
    blocks: blocks
  };
}

// -> { subject, html, text }. opts.pixelBase adds the open pixel <pixelBase>/<open_token>.gif, like the check-in email.
function buildBookingEmail(arrival, template, access, opts) {
  var a = arrival || {}, o = opts || {};
  var p = bookingEmailParts(a, template, access);
  var html = renderWelcome(bookingWelcomeSpec(a, template, access));
  var base = str(o.pixelBase).replace(/\/+$/, "");
  var token = str(a.open_token);
  if (base && token) {
    var src = escapeHtml(base + "/" + encodeURIComponent(token) + ".gif");
    var k = html.lastIndexOf("</body>");
    html = html.slice(0, k) + '<img src="' + src + '" width="1" height="1" alt="" style="display:block;border:0">\n' + html.slice(k);
  }
  return { subject: p.subject, html: html, text: bookingEmailText(p, str(a.student_email)) };
}
/* BK-CORE-END */
/* ROOMS-CORE-START */
/* ---- Rooms browser + room picker (arrivals.html only) ----------------------
   Outside ARR-CORE / CO-CORE / FU-CORE on purpose: those fences are pasted
   verbatim into n8n workflows, and nothing here belongs in an email. Rows are
   access_rooms_v rows (rooms-2026-10-04.sql): one per room, flat, with
   missing[] and upcoming_arrivals. */
var RM_COMBINING = new RegExp("[" + String.fromCharCode(0x0300) + "-" + String.fromCharCode(0x036F) + "]", "g");
function rmNorm(v) { return str(v).normalize("NFD").replace(RM_COMBINING, "").toLowerCase(); }
function rmWords(v) { return rmNorm(v).split(/[^a-z0-9]+/).filter(Boolean); }
function rmCompact(v) { return rmNorm(v).replace(/[^a-z0-9]+/g, ""); }
function rmCmp(x, y) { return String(x || "").localeCompare(String(y || ""), "en", { numeric: true, sensitivity: "base" }); }

// "1104 C" -> every token must hit the room: a 1-2 character token equals a whole word (so "C" is room C, not
// every "Cherry"); a longer one starts a word or sits inside the glued unit+label / room key ("1104c").
function roomMatches(row, q) {
  var r = row || {};
  var tokens = rmWords(q);
  if (!tokens.length) return true;
  var words = [].concat(rmWords(r.building), rmWords(r.unit), rmWords(r.room_label), rmWords(r.room_key));
  var glued = [rmCompact(r.room_key), rmCompact(str(r.unit) + str(r.room_label)), rmCompact(r.building)].join(" ");
  return tokens.every(function (t) {
    if (t.length <= 2) return words.indexOf(t) !== -1;
    return words.some(function (w) { return w.indexOf(t) === 0; }) || glued.indexOf(t) !== -1;
  });
}
function roomsFilter(rows, q, city) {
  return (rows || []).filter(function (r) { return (!city || r.city === city) && roomMatches(r, q); });
}
function roomTitle(r) { return str(r && r.room_label) || str(r && r.room_key); }
function roomOptionLabel(r) { var u = str(r && r.unit); return (u ? "Unit " + u + " · " : "") + roomTitle(r); }
// A view row with no access_rooms row (only an arrival names it) has updated_at null.
function roomSaved(r) { return !!(r && r.updated_at); }
function roomMissingLabel(k) { return missingLabel(k); }
function rmMissing(r) { return Array.isArray(r && r.missing) ? r.missing : []; }
function rmSortRooms(a, b) { return rmCmp(a.building, b.building) || rmCmp(a.unit, b.unit) || rmCmp(roomTitle(a), roomTitle(b)) || rmCmp(a.room_key, b.room_key); }

// rows -> [{building, city, rooms, ready, missing, upcoming, units:[{unit, wifi_name, wifi_password, unit_note,
// whole_unit, rooms:[row], ready, missing, upcoming}]}], buildings / units / rooms in natural order.
function roomsTree(rows) {
  var by = {};
  (rows || []).slice().sort(rmSortRooms).forEach(function (r) {
    var b = str(r.building); if (!b) return;
    var g = by[b] || (by[b] = { building: b, city: "", rooms: 0, ready: 0, missing: 0, upcoming: 0, units: [], _u: {} });
    if (!g.city && str(r.city)) g.city = str(r.city);
    var uk = str(r.unit);
    var u = g._u[uk];
    if (!u) { u = g._u[uk] = { unit: uk, wifi_name: "", wifi_password: "", unit_note: "", whole_unit: false, rooms: [], ready: 0, missing: 0, upcoming: 0 }; g.units.push(u); }
    if (r.whole_unit === true) u.whole_unit = true;
    if (!u.wifi_name && str(r.wifi_name)) u.wifi_name = str(r.wifi_name);
    if (!u.wifi_password && str(r.wifi_password)) u.wifi_password = str(r.wifi_password);
    if (!u.unit_note && str(r.unit_note)) u.unit_note = str(r.unit_note);
    u.rooms.push(r);
    var miss = rmMissing(r).length ? 1 : 0, up = +r.upcoming_arrivals || 0;
    g.rooms++; u.ready += 1 - miss; g.ready += 1 - miss; u.missing += miss; g.missing += miss; u.upcoming += up; g.upcoming += up;
  });
  return Object.keys(by).sort(rmCmp).map(function (k) { var g = by[k]; delete g._u; return g; });
}
// Rooms that can't be sent yet and have someone coming.
function roomsToCheck(rows) {
  return (rows || []).filter(function (r) { return rmMissing(r).length && (+r.upcoming_arrivals || 0) > 0; }).sort(rmSortRooms);
}

// Buildings with no room rows yet (only a roster, contract or saved building names them) -> empty roomsTree groups,
// so the Rooms page still shows their card with + Add unit. blds: [{building, city, upcoming}]. With a search, the
// building name must match it; without one, only buildings with someone coming show.
function roomsEmptyBuildings(blds, rows, q, city) {
  var have = {};
  (rows || []).forEach(function (r) { have[str(r.building)] = 1; });
  return (blds || []).filter(function (b) {
    var n = str(b && b.building);
    if (!n || have[n] || (city && b.city !== city)) return false;
    return str(q) ? roomMatches({ building: n }, q) : (+b.upcoming || 0) > 0;
  }).map(function (b) { return { building: str(b.building), city: str(b.city), rooms: 0, ready: 0, missing: 0, upcoming: +b.upcoming || 0, units: [] }; })
    .sort(function (a, b) { return rmCmp(a.building, b.building); });
}
// access_import_issues row -> "Row 34 in tab ‘Cherry S’: unit unreadable" (reason codes read as words).
function importIssueText(i) {
  var x = i || {};
  return "Row " + str(x.row_number) + (str(x.tab) ? " in tab ‘" + str(x.tab) + "’" : "") + ": " + (str(x.reason).replace(/_/g, " ") || "unreadable");
}
// -> [{building ('' = not known), tabs:[{tab, issues:[...]}]}]; known buildings first, rows in sheet order.
function groupImportIssues(issues) {
  var by = {};
  (issues || []).forEach(function (i) {
    var b = str(i && i.building), t = str(i && i.tab);
    var g = by[b] || (by[b] = { building: b, tabs: {}, order: [] });
    if (!g.tabs[t]) { g.tabs[t] = { tab: t, issues: [] }; g.order.push(t); }
    g.tabs[t].issues.push(i);
  });
  return Object.keys(by).sort(function (x, y) { return (x === "") - (y === "") || rmCmp(x, y); }).map(function (k) {
    var g = by[k];
    return { building: g.building, tabs: g.order.sort(rmCmp).map(function (t) {
      var e = g.tabs[t]; e.issues.sort(function (p, q) { return (+p.row_number || 0) - (+q.row_number || 0); }); return e;
    }) };
  });
}

// arrivals [{building, room_key, arrival_date, status}] -> {key: earliest open arrival date on/after today}.
function rmKey(building, roomKey) { return str(building) + "\u0001" + str(roomKey); }
function nextArrivalByRoom(arrivals, today) {
  var out = {};
  (arrivals || []).forEach(function (a) {
    if (!a || !str(a.room_key) || a.status === "cancelled" || a.status === "handled") return;
    var d = str(a.arrival_date).slice(0, 10);
    if (!d || d < str(today)) return;
    var k = rmKey(a.building, a.room_key);
    if (!out[k] || d < out[k]) out[k] = d;
  });
  return out;
}
function roomNext(map, room) { return (map && room && map[rmKey(room.building, room.room_key)]) || ""; }

// The ready-to-send email for a room, with a sample student: buildArrivalEmail(p.arrival, p.template, p.access).
function roomPreviewInput(room, template, nextDate) {
  var r = room || {};
  return {
    arrival: { student_name: "Student name", building: str(r.building), unit: str(r.unit), bed: "", room_key: str(r.room_key),
      arrival_date: str(nextDate), checkout_date: "" },
    template: template || { building: str(r.building) },
    access: r
  };
}

// Room picker for one arrival: its matched (saved) room, the building's saved rooms, and the roster's own room
// when staff chose another. roster = {roster_unit, roster_bed, roster_room_key} from the arrivals row (optional).
function roomPick(arrival, rows, roster) {
  var a = arrival || {}, b = str(a.building);
  var options = (rows || []).filter(function (r) { return str(r.building) === b && roomSaved(r); }).sort(rmSortRooms);
  var matched = null;
  if (str(a.room_key)) options.forEach(function (r) { if (str(r.room_key) === str(a.room_key)) matched = r; });
  var rosterRoom = "", x = roster || {};
  if (a.room_overridden && str(x.roster_room_key) && str(x.roster_room_key) !== str(a.room_key)) {
    var known = null;
    (rows || []).forEach(function (r) { if (str(r.building) === b && str(r.room_key) === str(x.roster_room_key)) known = r; });
    rosterRoom = roomOptionLabel({ unit: str(x.roster_unit) || (known && known.unit), room_label: known && known.room_label, room_key: x.roster_room_key });
  }
  return { matched: matched, overridden: !!a.room_overridden, rosterRoom: rosterRoom, options: options };
}
/* ROOMS-CORE-END */
/* ---- Upload roster: linked-workbook caches --------------------------------
   Outside the ARR-CORE fence on purpose: that fence is pasted verbatim into the
   n8n "Portal - Arrivals Send" workflow (n8n/arrivals/gen.js), which has no use
   for this; keeping it out leaves that live workflow unchanged.
   Kaplan rosters keep a full cached copy of a LINKED workbook in
   xl/externalLinks/externalLink1.xml (~100 MB inflated, so the .xlsx is ~9 MB
   while the roster itself is < 0.5 MB). stripExternalLinks drops
   xl/externalLinks/** without inflating them (fflate unzip filter) plus their
   references, so the upload fits the webhook's 3,000,000-char cap. Same logic
   as Limpio functions/_lib/rosters/strip.mjs (stripExternalLinksWith). ff =
   fflate (arrivals.html loads it lazily); anything else -> the same bytes. */
function stripExternalLinks(ff, bytes) {
  try {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (!(u.length > 4 && u[0] === 0x50 && u[1] === 0x4b && u[2] === 0x03 && u[3] === 0x04)) return bytes;
    let dropped = 0;
    const files = ff.unzipSync(u, { filter: f => (String(f.name).indexOf('xl/externalLinks/') === 0 ? (dropped++, false) : true) });
    if (!dropped) return bytes;
    const dec = s => ff.strFromU8(s);
    const enc = s => ff.strToU8(s);
    const edit = (name, fn) => { if (files[name]) files[name] = enc(fn(dec(files[name]))); };
    edit('xl/_rels/workbook.xml.rels', x => x.replace(/<(\w+:)?Relationship\b[^>]*?(externalLinks\/|\/externalLink")[^>]*?\/>/g, ''));
    edit('[Content_Types].xml', x => x.replace(/<(\w+:)?Override\b[^>]*?PartName="\/xl\/externalLinks\/[^>]*?\/>/g, ''));
    edit('xl/workbook.xml', x => x.replace(/<(\w+:)?externalReferences\b[^>]*?\/>/g, '')
      .replace(/<(\w+:)?externalReferences\b[\s\S]*?<\/(\w+:)?externalReferences>/g, ''));
    return ff.zipSync(files, { level: 6, mtime: new Date(1980, 0, 1) });   // fixed time: same file -> same bytes (sha256)
  } catch (e) { return bytes; }
}

function bytesToBase64(bytes) {
  var bin = "";
  for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/* SCHED-CORE-START */
// ───────── Scheduled tab (arrival-scheduling-2026-10-10.sql, arrival_schedule_v) ─────────
// One row per contract arrival × email type: checkin (Arrival instructions) | booking (Welcome) | room_change.
var SCHED_TYPE_LABEL = { checkin: "Arrival instructions", booking: "Welcome", room_change: "Room-change welcome" };
var SCHED_STATUS = {
  scheduled: { cls: "ready", label: "Scheduled" }, sending: { cls: "ready", label: "Sending…" },
  retrying: { cls: "failed", label: "Retrying" }, failed: { cls: "failed", label: "Failed" },
  held: { cls: "held", label: "Held" }, no_template: { cls: "missing", label: "No template" },
  needs_review: { cls: "missing", label: "Template not reviewed" }, needs_info: { cls: "missing", label: "Needs info" },
  missed: { cls: "failed", label: "Missed (move-in passed)" }, manual: { cls: "held", label: "Manual (Bookings)" },
  sent: { cls: "sent", label: "Sent" }, cancelled: { cls: "skipped", label: "Cancelled" }, handled: { cls: "skipped", label: "Handled" }
};
function schedTypeLabel(t) { return SCHED_TYPE_LABEL[t] || "Email"; }
function schedChip(r) {
  r = r || {};
  if (r.status === "sent" && r.changed_after_send) return { cls: "changed", label: "Changed after send" };
  if (r.status === "sent" && r.opened_at) return { cls: "opened", label: "Opened" + (r.open_count > 1 ? " ×" + r.open_count : "") };
  if (r.status === "retrying") return { cls: "failed", label: "Retrying (" + (Number(r.attempts) || 0) + "/3)" };
  if (r.status === "held" && r.held_by === "system:prior_sent") return { cls: "changed", label: "Update to send?" };
  if (r.status === "held" && r.held_by === "system:go_live") return { cls: "held", label: "Held at go-live" };
  if (r.status === "held" && r.held_by === "system:not_in_roster") return { cls: "held", label: "Not in latest roster" };
  return SCHED_STATUS[r.status] || { cls: "held", label: String(r.status || "Unknown") };
}
// Filter buckets: upcoming (on its way), exceptions (a person must act), sent, closed (cancelled / handled).
function schedBucket(r) {
  var s = r && r.status;
  if (s === "sent") return r.changed_after_send ? "exceptions" : "sent";
  if (s === "cancelled" || s === "handled") return "closed";
  if (s === "scheduled" || s === "sending" || s === "retrying" || s === "manual") return "upcoming";
  return "exceptions";
}
function schedCounts(rows) {
  var c = { upcoming: 0, exceptions: 0, sent: 0, closed: 0, all: 0 };
  (rows || []).forEach(function (r) { c[schedBucket(r)]++; c.all++; });
  return c;
}
// Property time zone, as SQL _arrival_tz.
function cityTz(city) {
  var c = String(city || "").trim().toLowerCase();
  if (c === "vancouver" || c === "victoria" || c === "west vancouver" || c === "north vancouver" || c === "burnaby") return "America/Vancouver";
  if (c === "guadalajara" || c === "zapopan" || c === "puerto vallarta" || c === "mexico") return "America/Mexico_City";
  return "America/Toronto";
}
// {ymd:'2026-10-25', hm:'10:00'} of an instant in a zone.
function zonedParts(iso, tz) {
  var d = new Date(iso);
  if (isNaN(d)) return null;
  var f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  var p = {}; f.formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
  return { ymd: p.year + "-" + p.month + "-" + p.day, hm: p.hour + ":" + p.minute };
}
// The instant (ISO, UTC) at local ymd + hm in a zone (DST-safe: corrects the guess with the zone's offset twice).
function zonedToUtc(ymd, hm, tz) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || "")), t = /^(\d{1,2}):(\d{2})$/.exec(String(hm || ""));
  if (!m || !t) return "";
  var want = Date.UTC(+m[1], +m[2] - 1, +m[3], +t[1], +t[2]);
  var guess = want;
  for (var i = 0; i < 2; i++) {
    var p = zonedParts(new Date(guess).toISOString(), tz);
    var pm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.ymd), pt = /^(\d{2}):(\d{2})$/.exec(p.hm);
    var got = Date.UTC(+pm[1], +pm[2] - 1, +pm[3], +pt[1], +pt[2]);
    guess += want - got;
  }
  return new Date(guess).toISOString();
}
var TZ_SHORT = { "America/Vancouver": "Vancouver time", "America/Toronto": "Toronto time", "America/Mexico_City": "Mexico City time" };
function schedWhen(iso, city) {
  var tz = cityTz(city), p = zonedParts(iso, tz);
  if (!p) return "";
  var d = new Date(Date.UTC(+p.ymd.slice(0, 4), +p.ymd.slice(5, 7) - 1, +p.ymd.slice(8, 10)));
  var DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return DAY[d.getUTCDay()] + " " + d.getUTCDate() + " " + MON[d.getUTCMonth()] + ", " + p.hm + " " + (TZ_SHORT[tz] || tz);
}
// What a person can do on a row. send = Send now; resend = Send updated (instructions already sent, details changed);
// release = unhold a 'system:prior_sent' hold and send the updated email.
function schedActions(r) {
  r = r || {};
  var s = r.status, miss = Array.isArray(r.missing) ? r.missing : [], open = s !== "sent" && s !== "cancelled" && s !== "handled";
  var a = { preview: true, history: true };
  var rosterOut = s === "held" && r.held_by === "system:not_in_roster";   // lifted by the school's next roster, not by Unhold
  a.send = open && !miss.length && s !== "sending" && (s !== "held" || rosterOut);   // a held email is unheld first
  a.release = s === "held" && r.held_by === "system:prior_sent" && !miss.length;
  a.resend = s === "sent" && !!r.changed_after_send && r.email_type === "checkin";
  a.reschedule = open && s !== "sending";
  a.hold = open && (s !== "held" || rosterOut) && s !== "sending";
  a.unhold = s === "held" && !rosterOut;
  a.cancel = open && s !== "sending";
  a.restore = s === "cancelled" && r.cancelled_by !== "contract" && r.cancelled_by !== "partner" && !(r.email_type === "checkin" && !r.cancelled_at);
  a.edit = r.email_type !== "checkin" ? open : true;   // check-in content = the building template
  a.date = s !== "cancelled";
  return a;
}
/* SCHED-CORE-END */

// ---- "Same building as…" (arrival-building-alias-2026-10-23.sql): the Rooms buildings another name most likely means.
// Words shared with the name, ignoring the generic ones every building has; best first, ties by name. Never the name itself.
var BUILDING_FILLER = { house: 1, residence: 1, residences: 1, apartment: 1, apartments: 1, apt: 1, the: 1, building: 1, flex: 1, only: 1 };
function buildingWords(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/)
    .filter(function (w) { return w && !BUILDING_FILLER[w]; });
}
function sameBuildingSuggestions(name, buildings) {
  var mine = buildingWords(name), set = {};
  mine.forEach(function (w) { set[w] = 1; });
  return (buildings || []).filter(function (b) { return b !== name; }).map(function (b) {
    var w = buildingWords(b), shared = w.filter(function (x) { return set[x]; }).length;
    return { building: b, score: shared ? shared / Math.max(w.length, mine.length) : 0 };
  }).filter(function (x) { return x.score > 0; })
    .sort(function (a, b) { return b.score - a.score || a.building.localeCompare(b.building); })
    .map(function (x) { return x.building; });
}
// Street address → comparison key: "260 Sackville Street, Toronto, ON, Canada" and "260 sackville st toronto" → "260 sackville st".
// Only the street part (before the first comma) counts; street-type words are shortened; unit prefixes ("1609-", "#210") dropped.
var STREET_ABBR = { street: "st", avenue: "ave", av: "ave", road: "rd", drive: "dr", boulevard: "blvd", place: "pl", lane: "ln",
  crescent: "cres", court: "ct", east: "e", west: "w", north: "n", south: "s" };
function addressKey(addr) {
  var s = String(addr || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(",")[0]
    .replace(/^\s*(unit|suite|apt|#)\s*[a-z0-9]+\s*[-,]?\s*/, "").replace(/^\s*[a-z0-9]+\s*-\s*(?=\d)/, "");
  var w = s.split(/[^a-z0-9]+/).filter(Boolean).map(function (x) { return STREET_ABBR[x] || x; });
  return w.length >= 2 && /\d/.test(w.join(" ")) ? w.join(" ") : "";
}
// Saved buildings (models with .saved, .address) other than `name` whose street address is the same as `address`.
function sameAddressBuildings(name, address, models) {
  var k = addressKey(address);
  if (!k) return [];
  return (models || []).filter(function (m) { return m && m.saved && m.building !== name && addressKey(m.address) === k; })
    .map(function (m) { return m.building; });
}


var ArrCore = {
  buildArrivalEmail: buildArrivalEmail, arrivalEmailSpec: arrivalEmailSpec, renderEmail: renderEmail,
  readiness: readiness, flattenAccess: flattenAccess, missingLabel: missingLabel,
  groupByBuilding: groupByBuilding, weekendOf: weekendOf, shiftWeekend: shiftWeekend, inWeekend: inWeekend,
  counts: counts, statusChip: statusChip, batchReady: batchReady, firstName: firstName, escapeHtml: escapeHtml, longDate: longDate,
  MISSING_ORDER: MISSING_ORDER, ARR_NOTICE: ARR_NOTICE,
  stripExternalLinks: stripExternalLinks, bytesToBase64: bytesToBase64,
  buildCheckoutEmail: buildCheckoutEmail, checkoutEmailSpec: checkoutEmailSpec, checkoutReadiness: checkoutReadiness,
  checkoutMissingLabel: checkoutMissingLabel, CO_MISSING_ORDER: CO_MISSING_ORDER,
  buildFollowupEmail: buildFollowupEmail, followupEmailSpec: followupEmailSpec, followupReadiness: followupReadiness,
  followupMissingLabel: followupMissingLabel, FU_MISSING_ORDER: FU_MISSING_ORDER,
  roomMatches: roomMatches, roomsFilter: roomsFilter, roomsTree: roomsTree, roomsEmptyBuildings: roomsEmptyBuildings, roomsToCheck: roomsToCheck, roomTitle: roomTitle,
  roomOptionLabel: roomOptionLabel, roomSaved: roomSaved, roomMissingLabel: roomMissingLabel, importIssueText: importIssueText,
  groupImportIssues: groupImportIssues, nextArrivalByRoom: nextArrivalByRoom, roomNext: roomNext, roomPreviewInput: roomPreviewInput,
  roomPick: roomPick,
  buildBookingEmail: buildBookingEmail, bookingEmailSpec: bookingEmailSpec, bookingWelcomeSpec: bookingWelcomeSpec,
  arrivalWelcomeSpec: arrivalWelcomeSpec, renderWelcome: renderWelcome, bookingEmailParts: bookingEmailParts,
  bookingReadiness: bookingReadiness, bookingMissingLabel: bookingMissingLabel, BK_MISSING_ORDER: BK_MISSING_ORDER,
  bookingTemplateWithOverrides: bookingTemplateWithOverrides,
  fill: fill, ACCESS_FIELDS: ACCESS_FIELDS,
  schedTypeLabel: schedTypeLabel, schedChip: schedChip, schedBucket: schedBucket, schedCounts: schedCounts, cityTz: cityTz,
  zonedParts: zonedParts, zonedToUtc: zonedToUtc, schedWhen: schedWhen, schedActions: schedActions, SCHED_STATUS: SCHED_STATUS,
  sameBuildingSuggestions: sameBuildingSuggestions, addressKey: addressKey, sameAddressBuildings: sameAddressBuildings
};
if (typeof window !== "undefined") window.ArrCore = ArrCore;
if (typeof module !== "undefined" && module.exports) module.exports = ArrCore;
})();
