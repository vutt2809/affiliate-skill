// Cover layouts and colour palettes for thumbnail.jpg, and the picker that rotates them so
// covers next to each other on the profile grid do not look like one template (TikTok flagged
// the channel for "mass uploading duplicate videos" on 16/11/2026).
//
// Every layout keeps its text and product inside the 3:4 band TikTok's profile grid shows
// (y ≈ 240..1680 of a 1080x1920 cover). The channel logo is drawn by thumbnail.mjs, bottom right.
// Each layout is {auto, css(px), body(o, h)}: `auto` = part of the automatic rotation; a layout
// with a title puts it in #title inside a fixed-height box so thumbnail.mjs can shrink long headlines.

/** Colour sets, as CSS variables. */
export const PALETTES = {
  'vang-hong': {accent: '#ffe14d', chip: '#ff2d55', panel: '#ffe14d', price: '#ee1d52', soft: '#fff6d6'},
  mint: {accent: '#7cf5d0', chip: '#0f9d8a', panel: '#5eead4', price: '#0f766e', soft: '#e3faf3'},
  cam: {accent: '#ffb347', chip: '#e8590c', panel: '#ffa94d', price: '#d9480f', soft: '#fff0e0'},
  lilac: {accent: '#e9c8ff', chip: '#8b5cf6', panel: '#c4b5fd', price: '#7c3aed', soft: '#f3e8ff'},
  'do-trang': {accent: '#ff5a5a', chip: '#111111', panel: '#ff5a5a', price: '#e11d48', soft: '#ffe9ec'},
};

// Cart icon as inline SVG: this machine's headless Chrome has no emoji font (🛒 renders as a box).
export const CART = `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-0.12em;margin-right:.3em"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L21.5 8H6.2"/></svg>`;
const cart = () => `<span class="cart">${CART}Giỏ hàng</span>`;

const pts = (o, h) => (o.points.length ? `<ul class="pts">${o.points.map((p) => `<li>${h.esc(p)}</li>`).join('')}</ul>` : '');
const price = (o, h) => (o.price ? `<span class="price">${h.esc(o.price)}</span>` : '');
const badge = (o, h) => (o.badge ? `<div class="chip">${h.esc(o.badge)}</div>` : '');

// Shared bits: headline style, chip, price tag, cart button.
const common = (px) => `
  .title{font-weight:900;color:#fff;text-align:center;line-height:1.12;font-size:${px(104)};
     -webkit-text-stroke:${px(3)} #000;paint-order:stroke fill;
     text-shadow:0 ${px(6)} 0 #000,0 0 ${px(18)} rgba(0,0,0,.55);overflow-wrap:anywhere}
  .title b{color:var(--accent)}
  .chip{display:inline-flex;align-items:center;padding:${px(12)} ${px(28)};border-radius:${px(999)};
     background:var(--chip);color:#fff;font-weight:800;font-size:${px(38)};letter-spacing:.02em;text-transform:uppercase;
     box-shadow:0 ${px(6)} ${px(18)} rgba(0,0,0,.35)}
  .price{padding:${px(10)} ${px(22)};border-radius:${px(16)};background:var(--price);color:#fff;font-weight:900;font-size:${px(46)};white-space:nowrap}
  .cart{padding:${px(10)} ${px(18)};border-radius:${px(16)};background:#111;color:#fff;font-weight:800;font-size:${px(30)};white-space:nowrap}
  .pts{list-style:none;display:flex;flex-direction:column;gap:${px(6)}}
  .pts li{color:#333;font-weight:700;font-size:${px(32)};line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .pts li::before{content:'✔';color:#16a34a;font-weight:900;margin-right:${px(10)}}`;

// Clean covers (the automatic rotation since 22/11/2026: the user found the card layouts below
// cluttered; no title since 25/11/2026, the user wanted the cover bare): the frame, low in the 3:4
// band the product photo and name, and a small channel logo (`logoSize`) over Flow's Gemini sparkle.
// Covers next to each other differ by frame and accent colour (the photo's border).
const clean = (px) => `
  .shade{position:absolute;inset:0;background:linear-gradient(0deg,rgba(0,0,0,.8) 0%,rgba(0,0,0,.45) 22%,rgba(0,0,0,0) 40%)}
  .prod{position:absolute;left:${px(70)};right:${px(250)};top:${px(1410)};height:${px(200)};
     display:flex;align-items:center;gap:${px(26)}}
  .pic{flex:0 0 ${px(200)};height:${px(200)};border-radius:${px(28)};background:#fff center/contain no-repeat;
     box-shadow:0 ${px(10)} ${px(28)} rgba(0,0,0,.45);border:${px(6)} solid var(--accent)}
  .pname{flex:1;min-width:0;color:#fff;font-weight:800;font-size:${px(50)};line-height:1.15;
     text-shadow:0 ${px(3)} ${px(12)} rgba(0,0,0,.6);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}`;
const cleanBody = (o, h) => `<div class="bg"></div><div class="shade"></div>
  <div class="prod">${o.hasPicture ? '<div class="pic"></div>' : ''}<div class="pname">${h.esc(o.name)}</div></div>`;

export const LAYOUTS = {
  // Premium review cover: face crisp on top, giant pop-out product photo floating outside a dark
  // glass info card at the bottom with glow, badge, price and cart button so scrollers immediately
  // recognize the product being reviewed.
  'noi-bat': {
    auto: true,
    logoSize: 165,
    css: (px) => `${common(px)}
  .shade{position:absolute;inset:0;background:
     radial-gradient(circle at 50% 24%,rgba(0,0,0,0) 28%,rgba(0,0,0,.45) 100%),
     linear-gradient(180deg,rgba(0,0,0,.28) 0%,rgba(0,0,0,0) 16%,rgba(0,0,0,0) 40%,rgba(0,0,0,.68) 62%,rgba(8,10,16,.92) 86%,rgba(8,10,16,.96) 100%)}
  .head{position:absolute;left:${px(44)};right:${px(44)};top:${px(700)};height:${px(360)};
     display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end;gap:${px(14)}}
  .title{text-align:left;font-size:${px(108)};line-height:1.06;-webkit-text-stroke:${px(4)} #000;
     text-shadow:0 ${px(8)} 0 #000,0 ${px(14)} ${px(28)} rgba(0,0,0,.75)}
  .card{position:absolute;left:${px(40)};right:${px(40)};top:${px(1160)};height:${px(430)};
     background:linear-gradient(135deg,rgba(16,18,28,.92),rgba(26,28,42,.88));
     border-radius:${px(44)};border:${px(5)} solid var(--accent);
     box-shadow:0 ${px(20)} ${px(55)} rgba(0,0,0,.65),0 0 ${px(34)} rgba(255,255,255,.12);
     display:flex;align-items:center;padding:${px(30)} ${px(34)} ${px(30)} ${px(470)}}
  .pop{position:absolute;left:${px(56)};top:${px(1080)};width:${px(410)};height:${px(470)};z-index:3;
     border-radius:${px(38)};background:#fff;padding:${px(14)};transform:rotate(-4deg);
     border:${px(7)} solid var(--accent);
     box-shadow:0 ${px(24)} ${px(56)} rgba(0,0,0,.7),0 0 ${px(36)} var(--accent)}
  .pop .pic{width:100%;height:100%;border-radius:${px(26)};background-color:#fff;background-position:center;background-size:contain;background-repeat:no-repeat}
  .pop-tag{position:absolute;top:${px(-22)};right:${px(-18)};padding:${px(10)} ${px(22)};border-radius:${px(999)};
     background:var(--chip);color:#fff;font-weight:900;font-size:${px(32)};letter-spacing:.03em;text-transform:uppercase;
     transform:rotate(6deg);box-shadow:0 ${px(8)} ${px(20)} rgba(0,0,0,.5);border:${px(4)} solid #fff}
  .info{flex:1;min-width:0;display:flex;flex-direction:column;gap:${px(14)};height:100%}
  .cat{align-self:flex-start;padding:${px(6)} ${px(18)};border-radius:${px(12)};background:var(--accent);color:#111;
     font-weight:900;font-size:${px(26)};text-transform:uppercase;letter-spacing:.03em}
  .name{color:#fff;font-weight:900;font-size:${px(48)};line-height:1.12;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .pts li{color:rgba(255,255,255,.92);font-size:${px(30)}}
  .pts li::before{color:var(--accent)}
  .buy{margin-top:auto;display:flex;align-items:center;gap:${px(12)};flex-wrap:wrap}
  .cart{background:#fff;color:#111;padding:${px(12)} ${px(24)};font-size:${px(34)}}`,
    body: (o, h) => `<div class="bg"></div><div class="shade"></div>
  <div class="head"><div class="title" id="title">${h.headline(o.headline)}</div></div>
  <div class="card"><div class="info">
    ${o.category ? `<div class="cat">${h.esc(o.category)}</div>` : ''}
    <div class="name">${h.esc(o.name)}</div>${pts(o, h)}
    <div class="buy">${price(o, h)}${cart()}</div></div></div>
  <div class="pop"><div class="pic"></div>${o.badge ? `<div class="pop-tag">${h.esc(o.badge)}</div>` : ''}</div>`,
  },

  // Bold magazine poster: giant tilted product on the right popping out of a bright accent panel,
  // crisp headline above, price & cart button on the left.
  'poster-review': {
    auto: true,
    logoSize: 165,
    css: (px) => `${common(px)}
  .shade{position:absolute;inset:0;background:
     linear-gradient(180deg,rgba(0,0,0,.22) 0%,rgba(0,0,0,0) 18%,rgba(0,0,0,0) 44%,rgba(0,0,0,.68) 66%,rgba(10,12,18,.94) 88%,rgba(10,12,18,.98) 100%)}
  .head{position:absolute;left:${px(44)};right:${px(44)};top:${px(700)};height:${px(360)};
     display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:${px(14)}}
  .title{font-size:${px(108)};line-height:1.06;-webkit-text-stroke:${px(4)} #000}
  .strip{position:absolute;left:${px(40)};right:${px(40)};top:${px(1170)};height:${px(420)};
     background:#fff;border-radius:${px(44)};border:${px(6)} solid var(--panel);
     box-shadow:0 ${px(20)} ${px(55)} rgba(0,0,0,.55);
     display:flex;align-items:center;padding:${px(28)} ${px(460)} ${px(28)} ${px(34)}}
  .pop{position:absolute;right:${px(56)};top:${px(1080)};width:${px(400)};height:${px(460)};z-index:3;
     border-radius:${px(38)};background:#fff;padding:${px(14)};transform:rotate(4deg);
     border:${px(7)} solid var(--chip);
     box-shadow:0 ${px(24)} ${px(56)} rgba(0,0,0,.65),0 0 ${px(30)} var(--panel)}
  .pop .pic{width:100%;height:100%;border-radius:${px(26)};background-color:#fff;background-position:center;background-size:contain;background-repeat:no-repeat}
  .pop-tag{position:absolute;top:${px(-22)};left:${px(-18)};padding:${px(10)} ${px(22)};border-radius:${px(999)};
     background:var(--chip);color:#fff;font-weight:900;font-size:${px(32)};letter-spacing:.03em;text-transform:uppercase;
     transform:rotate(-6deg);box-shadow:0 ${px(8)} ${px(20)} rgba(0,0,0,.5);border:${px(4)} solid #fff}
  .info{flex:1;min-width:0;display:flex;flex-direction:column;gap:${px(12)};height:100%}
  .cat{align-self:flex-start;padding:${px(6)} ${px(16)};border-radius:${px(12)};background:var(--soft);color:var(--chip);
     font-weight:800;font-size:${px(26)};text-transform:uppercase;letter-spacing:.03em}
  .name{color:#111;font-weight:900;font-size:${px(48)};line-height:1.12;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .buy{margin-top:auto;display:flex;align-items:center;gap:${px(12)};flex-wrap:wrap}
  .buy .cart{padding:${px(12)} ${px(24)};font-size:${px(34)}}`,
    body: (o, h) => `<div class="bg"></div><div class="shade"></div>
  <div class="head"><div class="title" id="title">${h.headline(o.headline)}</div></div>
  <div class="strip"><div class="info">
    ${o.category ? `<div class="cat">${h.esc(o.category)}</div>` : ''}
    <div class="name">${h.esc(o.name)}</div>${pts(o, h)}
    <div class="buy">${price(o, h)}${cart()}</div></div></div>
  <div class="pop"><div class="pic"></div>${o.badge ? `<div class="pop-tag">${h.esc(o.badge)}</div>` : ''}</div>`,
  },

  // `gon` and `gon-dai` once differed by title style; without a title they draw the same cover and
  // both stay so covers rendered earlier keep their recorded layout.
  gon: {auto: true, logoSize: 150, css: clean, body: cleanBody},
  'gon-dai': {auto: true, logoSize: 150, css: clean, body: cleanBody},

  // Older, busier layouts: out of the rotation, still usable through script.json thumbnail.layout.
  // Headline over the frame + white product card (name, points, price, cart).
  'the-san-pham': {
    auto: false,
    logoSize: 165,
    css: (px) => `${common(px)}
  .shade{position:absolute;inset:0;background:
     linear-gradient(180deg,rgba(0,0,0,.25) 0%,rgba(0,0,0,0) 18%,rgba(0,0,0,0) 38%,rgba(0,0,0,.55) 54%,rgba(0,0,0,.78) 66%,rgba(0,0,0,.75) 100%)}
  .head{position:absolute;left:${px(44)};right:${px(44)};top:${px(700)};height:${px(400)};
     display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:${px(14)}}
  .card{position:absolute;left:${px(40)};right:${px(40)};top:${px(1130)};height:${px(470)};
     background:#fff;border-radius:${px(44)};display:flex;gap:${px(30)};padding:${px(28)};
     box-shadow:0 ${px(18)} ${px(50)} rgba(0,0,0,.45);border:${px(6)} solid var(--panel)}
  .pic{flex:0 0 ${px(400)};height:${px(402)};border-radius:${px(30)};background-color:#fff;background-position:center;background-size:contain;background-repeat:no-repeat}
  .info{flex:1;min-width:0;display:flex;flex-direction:column;gap:${px(14)};padding-top:${px(4)}}
  .cat{align-self:flex-start;padding:${px(6)} ${px(18)};border-radius:${px(12)};background:var(--soft);color:var(--chip);
     font-weight:800;font-size:${px(28)};text-transform:uppercase;letter-spacing:.03em}
  .name{color:#111;font-weight:900;font-size:${px(52)};line-height:1.12;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  .buy{margin-top:auto;display:flex;align-items:center;gap:${px(14)};flex-wrap:wrap}
  .buy .cart{padding:${px(12)} ${px(24)};font-size:${px(34)}}`,
    body: (o, h) => `<div class="bg"></div><div class="shade"></div>
  <div class="head">${badge(o, h)}<div class="title" id="title">${h.headline(o.headline)}</div></div>
  <div class="card"><div class="pic"></div><div class="info">
    ${o.category ? `<div class="cat">${h.esc(o.category)}</div>` : ''}
    <div class="name">${h.esc(o.name)}</div>${pts(o, h)}
    <div class="buy">${price(o, h)}${cart()}</div></div></div>`,
  },

  // The frame almost bare, a very big headline mid-cover, a slim product strip under it.
  'tieu-de-lon': {
    auto: false,
    css: (px) => `${common(px)}
  .shade{position:absolute;inset:0;background:
     linear-gradient(180deg,rgba(0,0,0,.2) 0%,rgba(0,0,0,0) 22%,rgba(0,0,0,.45) 40%,rgba(0,0,0,.6) 60%,rgba(0,0,0,.15) 85%,rgba(0,0,0,.3) 100%)}
  .head{position:absolute;left:${px(40)};right:${px(40)};top:${px(420)};height:${px(800)};
     display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px(24)}}
  .title{font-size:${px(150)};line-height:1.05;-webkit-text-stroke:${px(4)} #000}
  .strip{position:absolute;left:${px(70)};right:${px(70)};top:${px(1290)};height:${px(230)};border-radius:${px(999)};
     background:rgba(255,255,255,.96);display:flex;align-items:center;gap:${px(26)};padding:0 ${px(34)} 0 ${px(20)};
     box-shadow:0 ${px(14)} ${px(40)} rgba(0,0,0,.4);border:${px(6)} solid var(--panel)}
  .pic{flex:0 0 ${px(190)};height:${px(190)};border-radius:50%;background:#f4f4f4 center/cover no-repeat}
  .name{flex:1;min-width:0;color:#111;font-weight:900;font-size:${px(44)};line-height:1.1;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}`,
    body: (o, h) => `<div class="bg"></div><div class="shade"></div>
  <div class="head">${badge(o, h)}<div class="title" id="title">${h.headline(o.headline)}</div></div>
  <div class="strip"><div class="pic"></div><div class="name">${h.esc(o.name)}</div>${o.price ? price(o, h) : cart()}</div>`,
  },

  // Frame on top, a solid colour panel below with a big tilted product photo, name and price.
  'san-pham-lon': {
    auto: false,
    css: (px) => `${common(px)}
  .bg{bottom:${px(820)};background-position:center 10%}
  .shade{position:absolute;left:0;right:0;top:0;height:${px(1100)};background:
     linear-gradient(180deg,rgba(0,0,0,.15) 0%,rgba(0,0,0,0) 24%,rgba(0,0,0,.22) 52%,rgba(0,0,0,.84) 100%)}
  .panel{position:absolute;left:0;right:0;top:${px(1040)};bottom:0;background:var(--soft);
     border-top:${px(10)} solid var(--panel);border-radius:${px(60)} ${px(60)} 0 0}
  .head{position:absolute;left:${px(44)};right:${px(44)};top:${px(460)};height:${px(440)};
     display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:${px(14)}}
  .pic{position:absolute;left:${px(70)};top:${px(940)};width:${px(540)};height:${px(540)};border-radius:${px(40)};
     background:#fff center/cover no-repeat;transform:rotate(-4deg);
     box-shadow:0 ${px(24)} ${px(50)} rgba(0,0,0,.35);border:${px(10)} solid #fff}
  .side{position:absolute;left:${px(644)};right:${px(44)};top:${px(1080)};height:${px(520)};
     display:flex;flex-direction:column;gap:${px(18)};justify-content:center}
  .name{color:#111;font-weight:900;font-size:${px(50)};line-height:1.12;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
  .pts li{white-space:normal;font-size:${px(30)}}
  .side .price{align-self:flex-start;transform:rotate(3deg)}
  .side .cart{align-self:flex-start;padding:${px(12)} ${px(24)};font-size:${px(34)}}`,
    body: (o, h) => `<div class="bg"></div><div class="shade"></div><div class="panel"></div>
  <div class="head">${badge(o, h)}<div class="title" id="title">${h.headline(o.headline)}</div></div>
  <div class="pic"></div>
  <div class="side"><div class="name">${h.esc(o.name)}</div>${pts({...o, points: o.points.slice(0, 2)}, h)}${o.price ? price(o, h) : cart()}</div>`,
  },

  // The full frame with a speech bubble (the character talking) and a small price tag.
  'bong-thoai': {
    auto: false,
    css: (px) => `${common(px)}
  .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35) 0%,rgba(0,0,0,.1) 40%,rgba(0,0,0,0) 60%,rgba(0,0,0,.35) 100%)}
  .bubble{position:absolute;left:${px(60)};right:${px(60)};top:${px(290)};height:${px(470)};background:#fff;border-radius:${px(70)};
     padding:${px(36)} ${px(48)};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px(14)};
     box-shadow:0 ${px(18)} ${px(44)} rgba(0,0,0,.4);border:${px(8)} solid var(--panel)}
  .bubble::after{content:'';position:absolute;left:${px(170)};bottom:${px(-70)};border:${px(40)} solid transparent;
     border-top:${px(46)} solid #fff;border-left:${px(14)} solid transparent;transform:skewX(-18deg)}
  .bubble .title{color:#111;-webkit-text-stroke:0;text-shadow:none;font-size:${px(90)}}
  .bubble .title b{color:#111;background:linear-gradient(transparent 52%,var(--accent) 52%,var(--accent) 92%,transparent 92%);padding:0 ${px(6)}}
  .bubble .chip{font-size:${px(30)};padding:${px(8)} ${px(22)}}
  .tag{position:absolute;left:${px(50)};top:${px(1380)};width:${px(560)};height:${px(250)};background:#fff;border-radius:${px(36)};
     display:flex;gap:${px(22)};padding:${px(22)};align-items:center;box-shadow:0 ${px(14)} ${px(40)} rgba(0,0,0,.4)}
  .pic{flex:0 0 ${px(206)};height:${px(206)};border-radius:${px(26)};background:#f4f4f4 center/cover no-repeat}
  .tagr{flex:1;min-width:0;display:flex;flex-direction:column;gap:${px(14)}}
  .name{color:#111;font-weight:900;font-size:${px(36)};line-height:1.12;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .tagr .price,.tagr .cart{align-self:flex-start}`,
    body: (o, h) => `<div class="bg"></div><div class="shade"></div>
  <div class="bubble">${badge(o, h)}<div class="title" id="title">${h.headline(o.quote ?? o.headline)}</div></div>
  <div class="tag"><div class="pic"></div><div class="tagr"><div class="name">${h.esc(o.name)}</div>${o.price ? price(o, h) : cart()}</div></div>`,
  },

  // Two frames stacked: before (top) and after (bottom). Only when the script asks for it: it
  // needs a real before/after in the video, else both halves look the same.
  'truoc-sau': {
    auto: false,
    css: (px) => `${common(px)}
  .bg{bottom:50%}
  .bg2{position:absolute;left:0;right:0;top:50%;bottom:0;background:#111 center/cover no-repeat}
  .bg,.bg2{border-bottom:${px(8)} solid #fff}
  .dim{position:absolute;left:0;right:0;top:0;bottom:50%;background:rgba(0,0,0,.25);backdrop-filter:grayscale(.85)}
  .lbl{position:absolute;left:${px(50)};padding:${px(10)} ${px(30)};border-radius:${px(18)};font-weight:900;font-size:${px(52)};
     color:#fff;box-shadow:0 ${px(6)} ${px(18)} rgba(0,0,0,.35);text-transform:uppercase}
  .l1{top:${px(290)};background:#555}
  .l2{top:${px(1220)};background:var(--chip)}
  .head{position:absolute;left:${px(40)};right:${px(40)};top:${px(760)};height:${px(400)};
     display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px(14)}}
  .head .title{font-size:${px(96)}}
  .mini{position:absolute;right:${px(50)};top:${px(1250)};width:${px(300)};background:#fff;border-radius:${px(30)};padding:${px(16)};
     display:flex;flex-direction:column;align-items:center;gap:${px(12)};box-shadow:0 ${px(14)} ${px(40)} rgba(0,0,0,.4);border:${px(6)} solid var(--panel)}
  .pic{width:${px(260)};height:${px(220)};border-radius:${px(20)};background:#f4f4f4 center/cover no-repeat}
  .mini .price{font-size:${px(40)}}`,
    body: (o, h) => `<div class="bg"></div><div class="dim"></div><div class="bg2"></div>
  <div class="lbl l1">Trước</div><div class="lbl l2">Sau</div>
  <div class="head">${badge(o, h)}<div class="title" id="title">${h.headline(o.headline)}</div></div>
  <div class="mini"><div class="pic"></div>${o.price ? price(o, h) : cart()}</div>`,
  },
};

export const AUTO_LAYOUTS = Object.keys(LAYOUTS).filter((k) => LAYOUTS[k].auto);

function choose(options, used, seed) {
  const free = options.filter((o) => !used.includes(o));
  const pool = free.length ? free : options;
  return pool[seed % pool.length];
}

/**
 * Picks the cover look {layout, palette}.
 * - `requested` (script.json thumbnail.layout / palette) wins;
 * - else `previous` (render.json of an earlier render) is kept, unless `fresh`;
 * - else a layout from `rotation` not used by the `avoid.layout` latest videos and a palette not
 *   used by the `avoid.palette` latest ones; `seed` (from the slug) makes the pick repeatable.
 * `recent` = recentLooks() of lib/variety.mjs, newest first.
 */
export function pickLook({requested = {}, previous = null, recent = [], seed = 0, rotation = AUTO_LAYOUTS, avoid = {}, fresh = false} = {}) {
  const usable = rotation.filter((k) => LAYOUTS[k]);
  const pool = usable.length ? usable : AUTO_LAYOUTS;
  const keep = (key, table) => (!fresh && previous?.[key] && table[previous[key]] ? previous[key] : null);
  // An earlier render's layout is kept only while it is still in the rotation, so re-rendering a
  // video made before a layout was retired gives it a current cover.
  const kept = keep('layout', LAYOUTS);
  const layout =
    requested.layout ?? (kept && pool.includes(kept) ? kept : null) ?? choose(pool, recent.slice(0, avoid.layout ?? 2).map((r) => r.thumbLayout), seed);
  const palette =
    requested.palette ?? keep('palette', PALETTES) ?? choose(Object.keys(PALETTES), recent.slice(0, avoid.palette ?? 3).map((r) => r.thumbPalette), Math.floor(seed / 7));
  return {layout, palette};
}
