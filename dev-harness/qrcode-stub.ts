// Sustituto offline de "qrcode" solo para el servidor de pruebas (dibuja un patrón, no un QR real).
export default {
  toDataURL: async (text: string) => {
    let cells = "";
    let h = 0;
    for (let i = 0; i < 625; i++) { h = (h * 31 + text.charCodeAt(i % text.length) + i) >>> 0; if (h % 3 === 0) cells += `<rect x="${i % 25}" y="${Math.floor(i / 25)}" width="1" height="1"/>`; }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25" shape-rendering="crispEdges"><rect width="25" height="25" fill="#fff"/><g fill="#111">${cells}</g></svg>`;
    return "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
  },
};
