window.AF = window.AF || {};

AF.TIERS = [
  { name: "Bronze",    minLevel: 1,   maxLevel: 9,    color: "#cd7f32", light: "#f5c38e", icon: "🛡️", cls: "tp-tier-name-bronze",    spark: "" },
  { name: "Silver",    minLevel: 10,  maxLevel: 19,   color: "#c0c0c0", light: "#f8fafc", icon: "⚔️", cls: "tp-tier-name-silver",    spark: "" },
  { name: "Gold",      minLevel: 20,  maxLevel: 29,   color: "#eab308", light: "#fef08a", icon: "🏅", cls: "tp-tier-name-gold",      spark: "" },
  { name: "Platinum",  minLevel: 30,  maxLevel: 49,   color: "#67e8f9", light: "#bae6fd", icon: "💠", cls: "tp-tier-name-platinum",  spark: "tp-spark-plat" },
  { name: "Diamond",   minLevel: 50,  maxLevel: 74,   color: "#a78bfa", light: "#ddd6fe", icon: "💎", cls: "tp-tier-name-diamond",   spark: "tp-spark-diam" },
  { name: "Mythic",    minLevel: 75,  maxLevel: 99,   color: "#f472b6", light: "#ffe4ef", icon: "🔮", cls: "tp-tier-name-mythic",    spark: "tp-spark-mythic" },
  { name: "Legend",    minLevel: 100, maxLevel: 124,  color: "#fbbf24", light: "#fef9c3", icon: "👑", cls: "tp-tier-name-legend",    spark: "tp-spark-legend" },
  { name: "Champion",  minLevel: 125, maxLevel: 149,  color: "#fb923c", light: "#fef3c7", icon: "🏆", cls: "tp-tier-name-champion",  spark: "tp-spark-champ" },
  { name: "Hero",      minLevel: 150, maxLevel: 174,  color: "#34d399", light: "#ecfdf5", icon: "🦁", cls: "tp-tier-name-hero",      spark: "tp-spark-hero" },
  { name: "Immortal",  minLevel: 175, maxLevel: 199,  color: "#f87171", light: "#ffe4e6", icon: "☠️", cls: "tp-tier-name-immortal",  spark: "tp-spark-immortal" },
  { name: "Celestial", minLevel: 200, maxLevel: 224,  color: "#818cf8", light: "#eef2ff", icon: "🌟", cls: "tp-tier-name-celestial", spark: "tp-spark-cel" },
  { name: "Cosmic",    minLevel: 225, maxLevel: 249,  color: "#c084fc", light: "#faf5ff", icon: "🌌", cls: "tp-tier-name-cosmic",    spark: "tp-spark-cosmic" },
  { name: "Divine",    minLevel: 250, maxLevel: 274,  color: "#fde047", light: "#fef9c3", icon: "🕊️", cls: "tp-tier-name-divine",    spark: "tp-spark-divine" },
  { name: "God",       minLevel: 275, maxLevel: null, color: "#dcebff", light: "#ffffff", icon: "⚜️", cls: "tp-tier-name-god",       spark: "tp-spark-plat" }
];

AF.AVATAR_FRAMES = [
  { id: "none", label: "Classic", cls: "" },
  { id: "crimson", label: "Crimson Eclipse", cls: "tp-frame-crimson" },
  { id: "gold", label: "Sovereign Gold", cls: "tp-frame-gold" },
  { id: "neon", label: "Blood Pulse", cls: "tp-frame-neon" },
  { id: "sakura", label: "Sakura Bloom", cls: "tp-frame-sakura" },
  { id: "emerald", label: "Emerald Aura", cls: "tp-frame-emerald" },
  { id: "galaxy", label: "Galaxy Ring", cls: "tp-frame-galaxy" }
];

AF.getEffectiveTiers = function() {
  const custom = (AF.store && AF.store.getConfig && AF.store.getConfig().customTiers) || {};
  return AF.TIERS.map(t => {
    const ov = custom[String(t.minLevel)];
    if (!ov || typeof ov !== "object") return t;
    return { ...t, name: ov.name || t.name, icon: ov.icon || t.icon };
  });
};

AF.rpForLevel = function(level) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  return (lv - 1) * (lv - 1) * 100;
};

AF.calcLevel = function(rp) {
  const safe = Math.max(0, Math.floor(Number(rp) || 0));
  const level = Math.floor(Math.sqrt(safe / 100)) + 1;
  const currentThreshold = AF.rpForLevel(level);
  const nextThreshold = AF.rpForLevel(level + 1);
  const currentLevelXp = Math.max(0, safe - currentThreshold);
  const xpForNext = Math.max(100, nextThreshold - currentThreshold);
  return {
    xp: safe, rp: safe, level, currentLevelXp, xpForNext, nextThreshold,
    rpToNextLevel: Math.max(0, nextThreshold - safe),
    progressPct: Math.max(0, Math.min(100, (currentLevelXp / xpForNext) * 100))
  };
};

AF.getTier = function(level) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const list = AF.getEffectiveTiers();
  for (let i = list.length - 1; i >= 0; i--) {
    if (lv >= list[i].minLevel) return list[i];
  }
  return list[0];
};

AF.getNextTier = function(level) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const list = AF.getEffectiveTiers();
  for (let i = 0; i < list.length; i++) {
    if (list[i].minLevel > lv) {
      return { ...list[i], requiredRp: AF.rpForLevel(list[i].minLevel) };
    }
  }
  return null;
};

AF.formatXp = function(n) {
  const v = Math.floor(Number(n) || 0);
  if (v >= 1e6) return (v / 1e6).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1") + "M";
  if (v >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return v.toLocaleString();
};

AF.renderTierName = function(name, rpOrLevel, isLevel) {
  const lv = isLevel ? Math.max(1, Math.floor(Number(rpOrLevel) || 1)) : AF.calcLevel(rpOrLevel).level;
  const tier = AF.getTier(lv);
  const esc = AF.esc(name);
  if (lv < 30) {
    return `<span class="tp-tier-name ${tier.cls}" style="--tp-tier-fallback:${tier.light}" title="${AF.esc(tier.name)} • Lv.${lv}">${esc}</span>`;
  }
  const godRing = tier.minLevel >= 275 ? `<span class="tp-god-ring" aria-hidden="true"></span>` : "";
  const sp1 = tier.spark ? `<span class="tp-tier-spark ${tier.spark}" style="left:14%;top:-5px;animation-delay:-0.5s" aria-hidden="true"></span>` : "";
  const sp2 = tier.spark ? `<span class="tp-tier-spark ${tier.spark}" style="left:72%;top:-4px;animation-delay:-2.9s" aria-hidden="true"></span>` : "";
  return `<span class="tp-tier-name tp-tier-premium ${tier.cls}" style="--tp-tier-fallback:${tier.light}" title="${AF.esc(tier.name)} • Lv.${lv}">${godRing}<span class="tp-tier-text">${esc}</span>${sp1}${sp2}</span>`;
};

AF.getFrameClass = function(frameId) {
  const f = AF.AVATAR_FRAMES.find(x => x.id === frameId);
  return f ? f.cls : "";
};
