// Genera los iconos PNG de la PWA rasterizando "VG" con Playfair Display.
// Uso: node scripts/gen-icons.cjs
const fs = require("fs");
const path = require("path");
const { Resvg } = require("@resvg/resvg-js");

const pub = path.join(__dirname, "..", "public");
const ttf = path.join(pub, "fonts", "playfair-display-v40-latin-900.ttf");

function svg({ maskable }) {
  const rx = maskable ? 0 : 112;
  const size = maskable ? 196 : 248;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7c6cf6"/><stop offset="1" stop-color="#d946ef"/></linearGradient></defs>
    <rect width="512" height="512" rx="${rx}" fill="#08090e"/>
    <rect width="512" height="512" rx="${rx}" fill="url(#g)" opacity="0.16"/>
    <text x="50%" y="52%" dominant-baseline="central" text-anchor="middle"
      font-family="Playfair Display" font-size="${size}" font-weight="900" letter-spacing="-6"
      fill="url(#g)">VG</text>
  </svg>`;
}

function render(svgStr, width, out) {
  const r = new Resvg(svgStr, {
    fitTo: { mode: "width", value: width },
    font: { fontFiles: [ttf], defaultFontFamily: "Playfair Display", loadSystemFonts: true },
  });
  fs.writeFileSync(path.join(pub, out), r.render().asPng());
  console.log("✓", out, width + "px");
}

render(svg({ maskable: false }), 192, "icon-192.png");
render(svg({ maskable: false }), 512, "icon-512.png");
render(svg({ maskable: true }), 512, "icon-512-maskable.png");
render(svg({ maskable: true }), 180, "apple-touch-icon.png");
console.log("Listo.");
