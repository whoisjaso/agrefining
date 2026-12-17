// Only local round and editorial constants enter the SVG templates.
// A distinct prefix keeps paint servers local when several drawings share a page.
const gold = ["#794217","#edb459","#fff2bc","#b07526","#ffe6a0","#fff7d7","#d6973e","#754019"];
const silver = ["#445565","#a5b6c6","#ffffff","#75879b","#dce9ee","#ffffff","#99aab7","#475766"];
function gradient(id, colors) {
  return `<linearGradient id="${id}" x2="100%" y2="22%">${colors.map((color,i) =>
    `<stop offset="${i/(colors.length-1)}" stop-color="${color}"/>`).join("")}</linearGradient>`;
}

function stamp(text, x, y, size, width, ink = "#472806") {
  return `<g class="engraving" transform="translate(${x} ${y})">
    <rect x="${-width/2}" y="${-size*.62}" width="${width}" height="${size*1.24}" rx="6" fill="#fff9df" fill-opacity=".57" stroke="${ink}" stroke-opacity=".44"/>
    <text y="${size*.35}" fill="${ink}" font-size="${size}" font-weight="bold" text-anchor="middle">${text}</text></g>`;
}

function ring(mark) {
  const face = "M20 148C22 248 298 248 300 148L295 192C275 293 45 293 25 192Z";
  return `<g transform="rotate(-12 160 160)">
    <ellipse cx="160" cy="166" rx="129" ry="86" fill="none" stroke="url(#G)" stroke-width="23"/>
    <path fill="url(#I)" d="M41 168C43 62 277 62 279 168L271 207C249 125 71 125 49 207Z"/>
    <path fill="url(#G)" stroke="#ffde91" d="M20 148C20 22 300 22 300 148L277 149C271 51 49 51 43 149Z"/>
    ${stamp(mark,160,117,35,107)}
    <path fill="url(#G)" stroke="#aa752e" d="${face}"/>
    <clipPath id="rim"><path d="${face}"/></clipPath>
    <g clip-path="url(#rim)"><path class="rim-light" fill="#fffbe6" opacity=".58" d="M-8 145H11L-21 264H-40Z"/></g>
    <path d="M20 148C20 250 300 250 300 148H277C252 221 68 221 43 148Z" fill="url(#I)" stroke="#ffe9a7" stroke-width="2"/>
    <path d="M34 200Q54 251 159 255" stroke="#fff3c1" stroke-width="2" fill="none"/>
  </g>`;
}

function chain(mark) {
  const links = [0,1,2,3].map(i => `<ellipse cx="${56-i*16}" cy="160" rx="18" ry="${i%2?5:14}" stroke="url(#G)" stroke-width="9" fill="none"/>`).join("");
  return `<g transform="rotate(-16 160 160) translate(16 16) scale(.9)">
    ${links}<g transform="translate(320 0) scale(-1 1)">${links}</g>
    <rect x="60" y="116" width="200" height="88" rx="29" fill="url(#I)" stroke="#ffe2a1" stroke-width="3"/>
    <rect x="60" y="110" width="200" height="84" rx="26" fill="url(#G)" stroke="#fff0bf" stroke-width="2"/>
    <path d="M220 112V194M231 116V191" stroke="#85521e" stroke-width="3"/>
    <rect x="192" y="98" width="40" height="15" rx="6" fill="url(#G)"/>
    ${stamp(mark,142,153,mark.length>4?32:36,143)}
  </g>`;
}

function melt(pair) {
  return pair.split(/\s+\/\s+/).map((symbol,i) => `<g transform="translate(${i?229:91} 153)">
    <g class="${i?"":"fusible"}">
      <path d="M0 -85C-8 -60 -57 -17 -57 14A57 57 0 1 0 57 14C57 -17 8 -60 0 -85" fill="url(#${symbol==="Au"?"G":"S"})"/>
      <path d="M-41 20Q-44 1 -17 -34" stroke="white" stroke-width="5" fill="none" stroke-linecap="round"/>
    </g>
    ${stamp(symbol,0,18,34,72,"#142638")}
  </g>`).join("");
}

function bar(mark) {
  return `<g transform="rotate(15 160 160)">
    <path d="M78 63L248 47L257 252L234 280H83L65 254Z" fill="url(#S)" stroke="#eef3fb"/>
    <rect x="65" y="37" width="182" height="216" rx="18" fill="url(#S)" stroke="#fff" stroke-width="3"/>
    <rect x="76" y="48" width="160" height="194" rx="13" fill="#e9f4ff" fill-opacity=".28" stroke="#697d92"/>
    <path d="M115 87H197M115 211H197" stroke="#647689" stroke-width="3"/>
    ${stamp(mark,156,146,mark.length>3?33:46,151,"#22364a")}
  </g>`;
}

function utensil(mark, spoon) {
  const bowl = spoon ? "M-15 115C-84 96 -54 5 0 5S84 96 15 115" :
    "M-15 115L-41 91V9H-32L-27 77H-18L-14 9H-6L-4 77H4L6 9H14L18 77H27L32 9H41V91L15 115";
  return `<path d="${bowl}C9 167 54 253 35 282Q0 312 -35 282C-54 253 -9 167 -15 115" fill="url(#S)" stroke="#fff" stroke-width="2"/>
    <g transform="rotate(90 0 226)">${stamp(mark,0,226,31,118,"#193046")}</g>`;
}

function scrap() {
  const grains = Array.from({length:48},(_,i) =>
    `<circle cx="${220+Math.sin(i*13)*(i+8)}" cy="${136+i*1.6}" r="${2+i%5}" fill="url(#G)"/>`).join("");
  return `<g class="offcuts" fill="none" stroke="url(#G)" stroke-width="14">
    <path d="M36 180L74 104L124 149M52 205L139 184M71 168Q93 124 131 183"/>
    <circle cx="76" cy="188" r="27"/></g><g class="sweeps">${grains}</g>
    <path d="M26 231H140M180 231H294" stroke="#e6c68f" stroke-width="3"/>`;
}

function earrings(mark) {
  return `<g fill="none" stroke="url(#G)" stroke-width="24">
    <ellipse cx="106" cy="139" rx="66" ry="91" transform="rotate(25 106 139)"/>
    <ellipse cx="210" cy="179" rx="66" ry="91" transform="rotate(25 210 179)"/>
    <path d="M116 52L160 67M226 94L264 110" stroke-width="31"/></g>
    <rect x="125" y="206" width="113" height="56" rx="20" fill="url(#G)"/>
    ${stamp(mark,181,234,33,99)}`;
}

function spool(mark) {
  const face = "M20 148C22 248 298 248 300 148L295 192C275 293 45 293 25 192Z";
  return `<g transform="rotate(-12 160 160)">
    <path d="M235 177Q290 176 288 264" fill="none" stroke="url(#S)" stroke-width="6"/>
    <ellipse cx="160" cy="228" rx="112" ry="42" fill="#425770" stroke="#a9bccd" stroke-width="4"/>
    ${Array.from({length:14},(_,i)=>`<ellipse cx="160" cy="${220-i*9}" rx="93" ry="31" fill="url(#S)" stroke="#536376" stroke-width="2"/>`).join("")}
    <ellipse cx="160" cy="92" rx="112" ry="42" fill="#43566b" stroke="#b8c5cd" stroke-width="4"/>
    <ellipse cx="160" cy="92" rx="32" ry="13" fill="#102538"/>
    ${stamp(mark,160,185,35,152,"#142638")}</g>`;
}

function weigh(mark, object) {
  const [weight, grade] = mark.split(/\s+\/\s+/);
  return `<g class="pan">
    <g transform="translate(40 ${object === chain ? 14 : -22}) scale(.75)">${object(grade)}</g>
    <rect x="38" y="178" width="244" height="16" rx="8" fill="url(#S)"/>
  </g>
  <path d="M82 200H238L265 259Q265 272 250 272H70Q55 272 55 259Z" fill="url(#S)" stroke="#eff4ff"/>
  <rect x="91" y="209" width="138" height="51" rx="8" fill="#10293b"/>
  <text x="160" y="246" text-anchor="middle" font-size="36" fill="#fff3cc">${weight}</text>`;
}

const drawings = {
  "gold-ring": ring,
  "gold-chain": chain,
  "silver-grain": melt,
  "palladium-grain": melt,
  "gold-scrap": scrap,
  "silver-flatware": mark => `<g transform="translate(160 160) rotate(-53) translate(0 -150)">${utensil(mark,false)}</g>`,
  "silver-spoons": () => `<g transform="translate(98 10)">${utensil("925",true)}</g>
    <g transform="translate(222 10)">${utensil("Plate",true)}</g>`,
  "platinum-bar": bar,
  "palladium-bar": bar,
  "gold-earrings": earrings,
  "silver-spool": spool,
  "ring-scale": mark => weigh(mark,ring),
  "chain-scale": mark => weigh(mark,chain)
};

export function metalArt(piece, mark, prefix) {
  const body = drawings[piece](mark).replaceAll("url(#", `url(#${prefix}-`).replace('id="rim"', `id="${prefix}-rim"`);
  return `<svg class="metal-art" viewBox="0 0 320 320" aria-hidden="true" focusable="false">
    <defs>${gradient(prefix+"-G",gold)}${gradient(prefix+"-I",gold.slice().reverse())}${gradient(prefix+"-S",silver)}</defs>
    <g class="specimen">${body}</g>
  </svg>`;
}
