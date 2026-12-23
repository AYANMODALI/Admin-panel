window.AF = window.AF || {};

AF.makeArt = function(title, c1, c2, badge, wide) {
  const w = wide ? 960 : 400;
  const h = wide ? 540 : 600;
  const safeT = String(title || "AYANFLIX").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").slice(0, 26);
  const safeB = String(badge || "HD").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").slice(0, 14);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1 || "#240004"}"/><stop offset="100%" stop-color="${c2 || "#080808"}"/></linearGradient>
      <radialGradient id="rg" cx="72%" cy="28%" r="55%"><stop offset="0%" stop-color="#E50914" stop-opacity="0.32"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#g)"/>
    <rect width="${w}" height="${h}" fill="url(#rg)"/>
    <rect x="${wide ? 64 : 26}" y="${wide ? 280 : 420}" width="${Math.max(58, safeB.length*10 + 18)}" height="24" rx="6" fill="#E50914"/>
    <text x="${wide ? 76 : 38}" y="${wide ? 296 : 436}" fill="#ffffff" font-family="Plus Jakarta Sans,sans-serif" font-weight="800" font-size="11" letter-spacing="1">${safeB}</text>
    <text x="${wide ? 64 : 26}" y="${wide ? 355 : 490}" fill="#ffffff" font-family="Outfit,sans-serif" font-weight="900" font-size="${wide ? 48 : 30}">${safeT}</text>
  </svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
};

AF.makeDefaultCatalog = () => [];
AF.SEED_LEADERBOARD = [];
