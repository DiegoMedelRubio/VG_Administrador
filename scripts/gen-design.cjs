// Genera diseños de prueba (PNG transparente) para simular un pedido de cliente.
// Uso: node scripts/gen-design.cjs <carpeta-salida>
const fs = require("fs");
const path = require("path");
const { Resvg } = require("@resvg/resvg-js");

const out = process.argv[2] || ".";
const ttf = path.join(__dirname, "..", "public", "fonts", "playfair-display-v40-latin-900.ttf");

function render(svg, w, file) {
  const r = new Resvg(svg, {
    fitTo: { mode: "width", value: w },
    font: { fontFiles: [ttf], defaultFontFamily: "Playfair Display", loadSystemFonts: true },
  });
  fs.writeFileSync(path.join(out, file), r.render().asPng());
  console.log("✓", file);
}

const escudo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 900">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7c3aed"/><stop offset="1" stop-color="#db2777"/>
    </linearGradient>
  </defs>
  <path d="M150 140 H750 V500 Q750 740 450 850 Q150 740 150 500 Z"
    fill="url(#g)" stroke="#1b1033" stroke-width="18"/>
  <path d="M150 140 H750 V500 Q750 740 450 850 Q150 740 150 500 Z"
    fill="none" stroke="#ffffff" stroke-width="6" opacity="0.5"/>
  <text x="450" y="430" text-anchor="middle" font-family="Playfair Display" font-weight="900"
    font-size="230" fill="#ffffff">PLD</text>
  <text x="450" y="560" text-anchor="middle" font-family="Playfair Display" font-weight="900"
    font-size="62" fill="#ffffff" letter-spacing="4">PEÑA LOS DEMOS</text>
  <text x="450" y="640" text-anchor="middle" font-family="Playfair Display" font-weight="900"
    font-size="90" fill="#ffe14d">2026</text>
</svg>`;

const texto = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 500">
  <text x="500" y="230" text-anchor="middle" font-family="Playfair Display" font-weight="900"
    font-size="200" fill="#1b1033">LOS</text>
  <text x="500" y="440" text-anchor="middle" font-family="Playfair Display" font-weight="900"
    font-size="200" fill="#7c3aed">DEMOS</text>
</svg>`;

render(escudo, 900, "escudo.png");
render(texto, 1000, "texto.png");
console.log("Listo en", out);
