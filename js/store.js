window.AF = window.AF || {};

(function() {
  const KEYS = {
    purged: "af_v1_purged",
    config: "af_v1_config",
    catalog: "af_v1_catalog",
    banners: "af_v1_banners",
    genres: "af_v1_genres",
    user: "af_v1_user",
    prefs: "af_v1_prefs",
    watchlist: "af_v1_watchlist",
    history: "af_v1_history",
    recentlyViewed: "af_v1_recent",
    recentSearches: "af_v1_searches",
    resume: "af_v1_resume",
    completed: "af_v1_completed",
    notifs: "af_v1_notifs",
    festivePref: "af_v1_festive_pref",
    rpLog: "af_v1_rp_log",
    rpMeta: "af_v1_rp_meta"
  };

  function read(k, fb) { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch { return fb; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function merge(base, over) {
    const out = Array.isArray(base) ? base.slice() : { ...base };
    if (!over || typeof over !== "object") return out;
    for (const k of Object.keys(over)) {
      if (over[k] && typeof over[k] === "object" && !Array.isArray(over[k]) && base[k] && typeof base[k] === "object") {
        out[k] = merge(base[k], over[k]);
      } else out[k] = over[k];
    }
    return out;
  }

  const emptyUser = {
    uid: "", username: "", displayName: "Guest", email: "", photoURL: "",
    emailVerified: false, bio: "", frame: "none", xp: 0, episodesWatched: 0,
    streakDays: 0, lastCheckIn: "", isLoggedIn: false, joinedAt: ""
  };

  const defaultPrefs = {
    autoNext: true,
    autoPlay: false,
    preferredLanguage: "hindi",
    ambientParticles: true
  };

  AF.store = {
    purgeLegacy() {
      try {
        if (localStorage.getItem(KEYS.purged) === "1") return;
        const drop = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith("us_pro_") || k.startsWith("us_clean_") || k.startsWith("toonplay_"))) drop.push(k);
        }
        drop.forEach(k => localStorage.removeItem(k));
        localStorage.setItem(KEYS.purged, "1");
      } catch (e) {}
    },

    getConfig() { return merge(AF.DEFAULT_CONFIG, read(KEYS.config, {})); },
    saveConfig(cfg) { const m = merge(AF.DEFAULT_CONFIG, cfg); write(KEYS.config, m); AF.applyBranding(m); return m; },

    getCatalog() { const s = read(KEYS.catalog, null); return Array.isArray(s) ? s : []; },
    saveCatalog(list) { write(KEYS.catalog, Array.isArray(list) ? list : []); return list; },

    getBanners() { const s = read(KEYS.banners, null); return Array.isArray(s) ? s : []; },
    saveBanners(list) { write(KEYS.banners, Array.isArray(list) ? list : []); return list; },

    getGenres() { const s = read(KEYS.genres, null); if (Array.isArray(s) && s.length) return s; const cg = this.getConfig().genres; return Array.isArray(cg) && cg.length ? cg : AF.DEFAULT_CONFIG.genres; },
    saveGenres(list) { write(KEYS.genres, Array.isArray(list) ? list : AF.DEFAULT_CONFIG.genres); },

    getUser() { return merge(emptyUser, read(KEYS.user, {})); },
    saveUser(u) {
      const m = merge(emptyUser, u);
      write(KEYS.user, m);
      if (AF.db && AF.db.isReady() && m.uid) AF.db.saveUserProfile(m.uid, m);
      return m;
    },
    clearUser() { localStorage.removeItem(KEYS.user); },

    getPrefs() { return merge(defaultPrefs, read(KEYS.prefs, {})); },
    savePrefs(p) { const m = merge(defaultPrefs, p); write(KEYS.prefs, m); return m; },

    getRpLog() { return read(KEYS.rpLog, []); },
    pushRpLog(points, reason) {
      const list = this.getRpLog();
      const d = new Date();
      list.unshift({
        id: "rp_" + Date.now() + Math.random().toString(36).slice(2, 5),
        points: Math.floor(Number(points) || 0),
        reason: String(reason || "Rank Points"),
        at: `${AF.todayKey()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
      });
      write(KEYS.rpLog, list.slice(0, 30));
    },

    addXp(amount, reason) {
      const pts = Math.max(0, Math.floor(Number(amount) || 0));
      if (!pts) return this.getUser();
      const u = this.getUser();
      const beforeLv = AF.calcLevel(u.xp).level;
      u.xp = (Number(u.xp) || 0) + pts;
      const afterLv = AF.calcLevel(u.xp).level;
      this.saveUser(u);
      this.pushRpLog(pts, reason);
      if (afterLv > beforeLv) {
        const tier = AF.getTier(afterLv);
        this.pushNotif(`Level Up! Lv.${afterLv} (${tier.name})`, `${reason || "Rank Points earned"} pushed you to Level ${afterLv}.`);
        if (AF.toast) AF.toast(`LEVEL UP! Lv.${afterLv} • ${tier.icon} ${tier.name} (+${pts} RP)`, "success");
      } else if (AF.toast && reason) {
        AF.toast(`+${pts} RP — ${reason}`, "success");
      }
      if (AF.renderNavbar && AF.currentRoute) AF.renderNavbar(AF.currentRoute.name);
      if (AF.renderSidebar && AF.currentRoute) AF.renderSidebar(AF.currentRoute.name);
      return u;
    },

    canClaimDaily() {
      const u = this.getUser();
      return u.lastCheckIn !== AF.todayKey();
    },

    claimDailyCheckIn() {
      const u = this.getUser();
      const today = AF.todayKey();
      if (u.lastCheckIn === today) return { ok: false, already: true, points: 0, streak: u.streakDays || 0 };
      const yest = AF.yesterdayKey();
      const nextStreak = u.lastCheckIn === yest ? (Number(u.streakDays || 0) + 1) : 1;
      const rules = this.getConfig().xpRules || {};
      const base = Number(rules.xpPerDailyCheckIn || 50);
      const bonus = Math.min(100, Math.max(0, nextStreak - 1) * Number(rules.xpStreakBonus || 10));
      const total = base + bonus;
      u.lastCheckIn = today;
      u.streakDays = nextStreak;
      this.saveUser(u);
      this.addXp(total, `Daily Check-In (Day ${nextStreak} Streak)`);
      return { ok: true, already: false, points: total, streak: nextStreak };
    },

    awardWatchTogetherOnce(roomId) {
      const meta = read(KEYS.rpMeta, { rooms: {}, wlDay: "", wlCount: 0 });
      if (meta.rooms && meta.rooms[roomId]) return false;
      meta.rooms = meta.rooms || {};
      meta.rooms[roomId] = Date.now();
      write(KEYS.rpMeta, meta);
      const pts = Number(this.getConfig().xpRules.xpPerWatchTogether || 40);
      this.addXp(pts, `Watch Together Room (${roomId})`);
      return true;
    },

    getWatchlist() { return read(KEYS.watchlist, []); },
    setWatchlist(list) { write(KEYS.watchlist, Array.isArray(list) ? list : []); },
    toggleWatchlist(item) {
      let list = this.getWatchlist();
      const idx = list.findIndex(x => x.id === item.id);
      let added = false;
      if (idx >= 0) list.splice(idx, 1);
      else {
        list.unshift({
          id: item.id, title: item.title, type: item.type, category: item.category,
          poster: item.poster, year: item.year, rating: item.rating, genres: item.genres || [], badge: item.badge || ""
        });
        added = true;
        // Small daily Rank Points reward (max 5 saves/day)
        const meta = read(KEYS.rpMeta, { rooms: {}, wlDay: "", wlCount: 0 });
        const today = AF.todayKey();
        if (meta.wlDay !== today) { meta.wlDay = today; meta.wlCount = 0; }
        if (meta.wlCount < 5) {
          meta.wlCount += 1;
          write(KEYS.rpMeta, meta);
          const pts = Number(this.getConfig().xpRules.xpPerWatchlistAdd || 10);
          if (pts > 0) this.addXp(pts, `Saved "${item.title}" to My List`);
        }
      }
      write(KEYS.watchlist, list);
      const u = this.getUser();
      if (u.uid && AF.db && AF.db.isReady()) AF.db.syncWatchlist(u.uid, list);
      return added;
    },
    inWatchlist(id) { return this.getWatchlist().some(x => x.id === id); },
    clearWatchlist() {
      write(KEYS.watchlist, []);
      const u = this.getUser();
      if (u.uid && AF.db && AF.db.isReady()) AF.db.syncWatchlist(u.uid, []);
    },

    getHistory() { return read(KEYS.history, []); },
    setHistory(list) { write(KEYS.history, Array.isArray(list) ? list : []); },
    saveHistory(item, epNum, pct) {
      let list = this.getHistory().filter(x => x.id !== item.id);
      list.unshift({
        id: item.id, title: item.title, type: item.type, category: item.category,
        poster: item.poster, backdrop: item.backdrop, ep: epNum || 1,
        progressPct: Math.max(0, Math.min(100, Math.round(pct || 0))), playedAt: Date.now()
      });
      list = list.slice(0, 60);
      write(KEYS.history, list);
      const u = this.getUser();
      if (u.uid && AF.db && AF.db.isReady()) AF.db.syncHistory(u.uid, list);
    },
    removeHistory(id) {
      const list = this.getHistory().filter(x => x.id !== id);
      write(KEYS.history, list);
      const u = this.getUser();
      if (u.uid && AF.db && AF.db.isReady()) AF.db.syncHistory(u.uid, list);
    },
    clearHistory() {
      write(KEYS.history, []);
      const u = this.getUser();
      if (u.uid && AF.db && AF.db.isReady()) AF.db.syncHistory(u.uid, []);
    },

    getRecentlyViewed() { return read(KEYS.recentlyViewed, []); },
    addRecentlyViewed(item) {
      let list = this.getRecentlyViewed().filter(x => x.id !== item.id);
      list.unshift({ id: item.id, title: item.title, type: item.type, category: item.category, poster: item.poster, year: item.year, rating: item.rating });
      write(KEYS.recentlyViewed, list.slice(0, 20));
    },

    getRecentSearches() { return read(KEYS.recentSearches, []); },
    addRecentSearch(q) {
      const s = String(q || "").trim();
      if (!s) return;
      let list = this.getRecentSearches().filter(x => x.toLowerCase() !== s.toLowerCase());
      list.unshift(s);
      write(KEYS.recentSearches, list.slice(0, 8));
    },
    clearRecentSearches() { write(KEYS.recentSearches, []); },

    getResume(key) { return Number(read(KEYS.resume, {})[key] || 0); },
    saveResume(key, val) { const m = read(KEYS.resume, {}); m[key] = Math.max(0, Number(val) || 0); write(KEYS.resume, m); },

    isCompleted(key) { return !!read(KEYS.completed, {})[key]; },
    markCompleted(key, title, epNum) {
      const m = read(KEYS.completed, {});
      if (m[key]) return false;
      m[key] = Date.now();
      write(KEYS.completed, m);
      const u = this.getUser();
      u.episodesWatched = (u.episodesWatched || 0) + 1;
      this.saveUser(u);
      this.addXp(this.getConfig().xpRules.xpPerComplete || 120, `Completed ${title} EP ${epNum}`);
      return true;
    },

    getNotifs() { return read(KEYS.notifs, []); },
    pushNotif(title, body) {
      const l = this.getNotifs();
      l.unshift({ id: "n_" + Date.now(), title, body, time: "Just now", read: false });
      write(KEYS.notifs, l.slice(0, 25));
    },
    markAllNotifsRead() { write(KEYS.notifs, this.getNotifs().map(n => ({ ...n, read: true }))); },

    getFestivePref() { return read(KEYS.festivePref, {}); },
    setFestivePref(k, v) { const p = this.getFestivePref(); p[k] = !!v; write(KEYS.festivePref, p); },

    // Combined leaderboard so user's OWN Rank Points always appear immediately!
    getCombinedLeaderboard() {
      const remote = Array.isArray(AF.liveLeaderboard) ? AF.liveLeaderboard : [];
      const me = this.getUser();
      const map = new Map();
      for (const r of remote) {
        const key = r.uid || r.username;
        if (!key) continue;
        map.set(key, {
          uid: r.uid || "",
          displayName: r.displayName || r.username || "Member",
          username: r.username || "member",
          photoURL: r.photoURL || "",
          frame: r.frame || "none",
          xp: Number(r.xp || 0),
          episodes: Number(r.episodes || 0),
          streak: Number(r.streak || 0),
          isMe: !!(me.uid && r.uid === me.uid)
        });
      }
      if (me.isLoggedIn || Number(me.xp || 0) > 0) {
        const myKey = me.uid || "__local_me__";
        map.set(myKey, {
          uid: me.uid || "",
          displayName: me.isLoggedIn ? (me.displayName || me.username || "Member") : "You (Guest)",
          username: me.username || "local",
          photoURL: me.photoURL || "",
          frame: me.frame || "none",
          xp: Number(me.xp || 0),
          episodes: Number(me.episodesWatched || 0),
          streak: Number(me.streakDays || 0),
          isMe: true
        });
      }
      return Array.from(map.values()).sort((a, b) => b.xp - a.xp);
    },

    clearAllLocal() {
      Object.values(KEYS).forEach(k => localStorage.removeItem(k));
      sessionStorage.clear();
      localStorage.setItem(KEYS.purged, "1");
    }
  };

  AF.applyBranding = function(cfg) {
    const c = cfg || AF.store.getConfig();
    const root = document.documentElement;
    document.title = `${c.siteName || "AYANFLIX"} — ${c.tagline || "Watch Beyond Limits."}`;
    if (c.accentColor) {
      root.style.setProperty("--af-red", c.accentColor);
      root.style.setProperty("--af-red-rgb", AF.hexToRgbStr(c.accentColor));
    }
    if (c.crimsonColor) root.style.setProperty("--af-crimson", c.crimsonColor);
    if (c.bgColor) { root.style.setProperty("--af-bg", c.bgColor); document.body.style.background = c.bgColor; }
    if (c.surfaceColor) root.style.setProperty("--af-bg-2", c.surfaceColor);
    if (c.faviconUrl && AF.safeUrl(c.faviconUrl)) {
      let lnk = document.querySelector('link[rel="icon"]');
      if (lnk) lnk.setAttribute("href", AF.safeUrl(c.faviconUrl));
    }
    const sw = document.getElementById("splash-wordmark");
    if (sw && AF.safeUrl(c.logoUrl)) { sw.src = AF.safeUrl(c.logoUrl); sw.alt = c.siteName || "AYANFLIX"; }
    const se = document.getElementById("splash-emblem");
    if (se && AF.safeUrl(c.compactLogoUrl)) { se.src = AF.safeUrl(c.compactLogoUrl); }
    const ss = document.getElementById("splash-sub");
    if (ss && c.splashText) { ss.textContent = c.splashText; }
  };
})();
