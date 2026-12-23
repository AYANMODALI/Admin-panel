window.AF = window.AF || {};

AF.DEFAULT_LANGUAGES = [
  { name: "Hindi", native: "हिन्दी", code: "hindi", count: "Dubbed", accent: "#ff6b73" },
  { name: "Telugu", native: "తెలుగు", code: "telugu", count: "Dubbed", accent: "#fca5a5" },
  { name: "Tamil", native: "தமிழ்", code: "tamil", count: "Dubbed", accent: "#fb7185" },
  { name: "Malayalam", native: "മലയാളം", code: "malayalam", count: "Dubbed", accent: "#e5e5e5" },
  { name: "Kannada", native: "ಕನ್ನಡ", code: "kannada", count: "Dubbed", accent: "#d4d4d4" },
  { name: "Bengali", native: "বাংলা", code: "bengali", count: "Dubbed", accent: "#f87171" },
  { name: "English", native: "English", code: "english", count: "Sub / Dub", accent: "#ffffff" },
  { name: "Japanese", native: "日本語", code: "japanese", count: "Original", accent: "#ff4d58" },
  { name: "Korean", native: "한국어", code: "korean", count: "Sub / Dub", accent: "#cbd5e1" }
];

AF.LANGUAGES = AF.DEFAULT_LANGUAGES;

AF.DEFAULT_CONFIG = {
  siteName: "AYANFLIX",
  tagline: "Watch Beyond Limits.",
  splashText: "WATCH BEYOND LIMITS.",
  logoUrl: "icons/logo-main.svg",
  compactLogoUrl: "icons/logo-compact.svg",
  faviconUrl: "icons/favicon.svg",
  heroBgUrl: "icons/hero-eclipse-bg.png",
  accentColor: "#E50914",
  crimsonColor: "#8B0000",
  bgColor: "#080808",
  surfaceColor: "#111111",
  apiMode: "cloud", // "cloud" | "empty" | "anilist" | "worker"
  workerBaseUrl: "",
  publicSiteUrl: "",
  features: {
    splashLoader: true,
    ambientParticles: true,
    festiveThemes: false,
    festiveForceId: "off", // "off" | "auto" | festive id
    miniArcade: true,
    watchTogether: true,
    leaderboard: true,
    maintenanceMode: false,
    maintenanceMessage: "AYANFLIX will be back shortly."
  },
  heroEmpty: {
    badge: "ANIME • MOVIES • SERIES",
    title: "Watch",
    highlight: "Beyond Limits.",
    desc: "Stream anime series, anime movies, web series, and TV shows in a dark crimson cinematic interface.",
    cta1Text: "Explore Catalog",
    cta1Href: "#/search",
    cta2Text: "Watch Together",
    cta2Href: "#/watch-together"
  },
  tripleTiles: [
    { badge: "ANIME", title: "Anime Series", subtitle: "Subbed & multi-audio shows", href: "#/category/anime", chipCls: "af-chip-red" },
    { badge: "MOVIES", title: "Feature Films", subtitle: "Theatrical & animated cinema", href: "#/movies", chipCls: "af-chip-silver" },
    { badge: "SERIES", title: "Web & TV Series", subtitle: "Seasons, episodes & watch parties", href: "#/category/series", chipCls: "af-chip-gold" }
  ],
  homeSections: {
    tripleTiles: true,
    rpStrip: true,
    continueWatching: true,
    trending: true,
    popularAnime: true,
    recentlyAdded: true,
    animeMovies: true,
    popularSeries: true,
    topRated: true,
    recommended: true,
    newEpisodes: true,
    watchlist: true,
    languages: true,
    miniArcade: true
  },
  mobileDock: [
    { id: "anime",       label: "Anime",  href: "#/category/anime", icon: "anime",    center: false },
    { id: "trending",    label: "Hot",    href: "#/trending",       icon: "trending", center: false },
    { id: "home",        label: "Home",   href: "#/home",           icon: "home",     center: true  },
    { id: "leaderboard", label: "Ranks",  href: "#/leaderboard",    icon: "trophy",   center: false },
    { id: "movies",      label: "Movies", href: "#/movies",         icon: "movies",   center: false }
  ],
  announcement: { enabled: false, text: "", link: "" },
  social: { telegram: "", whatsapp: "", discord: "", instagram: "", youtube: "", email: "" },
  footerText: "only plays authorized user-configured streams and metadata.",
  legalPages: {
    about: "AYANFLIX — Watch Beyond Limits. A dark crimson cinematic platform for anime, anime movies, web series, and TV shows.",
    contact: "Support details can be configured from your site settings.",
    terms: "Only authorized, licensed, or self-hosted video streams and artwork should be published on this platform.",
    dmca: "AYANFLIX does not bundle or host copyrighted video files. Report any unauthorized links for prompt removal."
  },
  xpRules: {
    xpPerComplete: 120,
    xpPerDailyCheckIn: 50,
    xpStreakBonus: 10,
    xpPerArcadeWin: 25,
    xpPerWatchlistAdd: 10,
    xpPerWatchTogether: 40,
    completeThresholdPct: 50
  },
  genres: [
    "Action", "Adventure", "Anime", "Comedy", "Drama", "Fantasy",
    "Horror", "Mecha", "Mystery", "Romance", "Sci-Fi", "Slice of Life",
    "Sports", "Supernatural", "Thriller"
  ],
  languages: AF.DEFAULT_LANGUAGES,
  customTiers: {},
  heroIds: []
};

AF.getLanguages = function() {
  const cfg = AF.store && AF.store.getConfig ? AF.store.getConfig() : AF.DEFAULT_CONFIG;
  return Array.isArray(cfg.languages) && cfg.languages.length ? cfg.languages : AF.DEFAULT_LANGUAGES;
};

AF.hexToRgbStr = function(hex) {
  const m = String(hex || "").trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return "229, 9, 20";
  let h = m[1];
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  const n = parseInt(h, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
};

AF.esc = function(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

AF.safeUrl = function(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  if (s.startsWith("data:image/")) return s;
  if (s.startsWith("./") || s.startsWith("icons/") || s.startsWith("/") || s.startsWith("#")) return s;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
  } catch (e) {}
  return "";
};

AF.formatTime = function(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`
    : `${m}:${String(r).padStart(2, "0")}`;
};

AF.todayKey = function() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

AF.yesterdayKey = function() {
  const d = new Date(Date.now() - 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

AF.hashPass = async function(str) {
  const v = String(str || "");
  if (!v) return "";
  if (window.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("af_room:" + v));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
  }
  return "r_" + btoa(unescape(encodeURIComponent(v)));
};
