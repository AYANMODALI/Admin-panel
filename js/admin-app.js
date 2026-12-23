window.AF = window.AF || {};

AF.toast = function(msg, type) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  el.className = `af-toast ${type || "info"}`;
  el.innerHTML = `<span style="width:18px;height:18px;border-radius:999px;background:${type==="error"?"#E50914":type==="success"?"#059669":"#333"};display:inline-flex;align-items:center;justify-content:center;font-weight:900;font-size:10px;flex-shrink:0">${type==="error"?"!":type==="success"?"✓":"i"}</span><span>${AF.esc(msg)}</span>`;
  root.appendChild(el);
  setTimeout(() => { el.remove(); }, 3400);
};

// Client-side image compressor so uploaded thumbnails & logos fit cleanly in RTDB free tier
AF.compressImage = function(file, maxW, keepAlpha) {
  return new Promise((resolve, reject) => {
    if (!file) { reject(new Error("No file selected")); return; }
    if (file.type === "image/svg+xml") {
      if (file.size > 40000) { reject(new Error("SVG too large (max 40 KB)")); return; }
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(new Error("Failed to read SVG"));
      fr.readAsDataURL(file);
      return;
    }
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const mw = maxW || 640;
        const scale = img.width > mw ? (mw / img.width) : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const out = keepAlpha ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.78);
        resolve(out);
      };
      img.onerror = () => reject(new Error("Invalid image file"));
      img.src = fr.result;
    };
    fr.onerror = () => reject(new Error("Could not read file"));
    fr.readAsDataURL(file);
  });
};

AF.bindImgUpload = function(container, fileSel, inputSel, previewSel, maxW, keepAlpha) {
  const fEl = container.querySelector(fileSel);
  const tEl = container.querySelector(inputSel);
  const pEl = container.querySelector(previewSel);
  if (!fEl || !tEl) return;
  tEl.addEventListener("input", () => {
    if (pEl) pEl.src = AF.safeUrl(tEl.value) || "icons/favicon.svg";
  });
  fEl.addEventListener("change", async () => {
    const file = fEl.files && fEl.files[0];
    if (!file) return;
    try {
      const dataUrl = await AF.compressImage(file, maxW || 640, !!keepAlpha);
      tEl.value = dataUrl;
      if (pEl) pEl.src = dataUrl;
      AF.toast("Image uploaded & compressed!", "success");
    } catch (e) {
      AF.toast(e.message || "Image upload failed", "error");
    }
    fEl.value = "";
  });
};

function deepMerge(base, over) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  if (!over || typeof over !== "object") return out;
  for (const k of Object.keys(over)) {
    if (over[k] && typeof over[k] === "object" && !Array.isArray(over[k]) && base[k] && typeof base[k] === "object" && !Array.isArray(base[k])) {
      out[k] = deepMerge(base[k], over[k]);
    } else out[k] = over[k];
  }
  return out;
}

AF.admin = {
  tab: "analytics",
  editingId: null,
  draftSeasons: null,
  editingBannerId: null,
  userFilter: "",
  currentUser: null,
  isAuthorized: false,
  catalog: [],
  banners: [],
  genres: [],
  users: [],
  reports: [],
  pubSettings: deepMerge(AF.DEFAULT_CONFIG, {}),

  async boot() {
    const root = document.getElementById("admin-root");
    root.innerHTML = `<div class="adm-login-wrap"><div class="adm-login-card" style="text-align:center"><img src="icons/logo-loading.svg" style="width:68px;margin:0 auto" alt=""/><p class="af-small af-muted af-mt-2">Verifying secure session...</p></div></div>`;

    await AF.db.init();
    if (!AF.db.isReady()) {
      this.renderLogin("Backend SDK could not load. Open via http/https with internet.");
      return;
    }

    AF.db.getAuth().onAuthStateChanged(async (user) => {
      this.currentUser = user;
      if (!user) { this.isAuthorized = false; this.renderLogin(); return; }
      const allowed = await AF.db.checkIsAdmin(user);
      this.isAuthorized = allowed;
      if (!allowed) { this.renderUnauthorized(user); return; }
      await this.loadData();
      this.renderDashboard();
    });
  },

  async loadData() {
    const [cat, ban, gen, users, reps, ps] = await Promise.all([
      AF.db.fetchCatalog(true),
      AF.db.fetchBanners(),
      AF.db.fetchGenres(),
      AF.db.adminFetchUsers().catch(() => []),
      AF.db.adminFetchReports().catch(() => []),
      AF.db.fetchPublicSettings()
    ]);
    this.catalog = cat || [];
    this.banners = ban || [];
    this.pubSettings = deepMerge(AF.DEFAULT_CONFIG, ps || {});
    this.genres = Array.isArray(gen) && gen.length ? gen : (this.pubSettings.genres || AF.DEFAULT_CONFIG.genres);
    this.users = users || [];
    this.reports = reps || [];
    AF.store.saveConfig(this.pubSettings);
    AF.applyBranding(this.pubSettings);
  },

  async saveSettingsPatch(patch, okMsg) {
    const next = deepMerge(this.pubSettings, patch);
    await AF.db.adminSavePublicSettings(next);
    this.pubSettings = next;
    AF.store.saveConfig(next);
    AF.applyBranding(next);
    AF.toast(okMsg || "Settings saved live!", "success");
  },

  renderLogin(errMsg) {
    const root = document.getElementById("admin-root");
    root.innerHTML = `
      <div class="adm-login-wrap">
        <div class="adm-login-card">
          <div style="text-align:center;margin-bottom:18px">
            <img src="icons/logo-main.svg" alt="AYANFLIX" style="height:44px;margin:0 auto" />
            <div style="margin-top:8px"><span class="af-chip af-chip-red">STANDALONE ADMIN PANEL</span></div>
          </div>
          ${errMsg ? `<div class="adm-alert af-mb-2">${AF.esc(errMsg)}</div>` : ""}
          <button type="button" class="af-btn-white" style="width:100%;margin-bottom:14px" id="adm-google">Sign In with Google</button>
          <form id="adm-login-form" class="af-stack">
            <div><label class="af-label">Admin Email</label><input id="adm-em" type="email" class="af-input" placeholder="admin@yourdomain.com" required /></div>
            <div><label class="af-label">Password</label><input id="adm-pw" type="password" class="af-input" placeholder="Password" required /></div>
            <button type="submit" class="af-btn-red" style="width:100%">Verify &amp; Enter Dashboard</button>
          </form>
          <p class="af-small af-dim af-mt-3" style="text-align:center">Authorization is verified server-side via Custom Claim (<code class="font-mono">admin: true</code>) or locked UID whitelist and security rules.</p>
        </div>
      </div>`;
    const g = root.querySelector("#adm-google");
    if (g) g.onclick = async () => { try { await AF.auth.signInGoogle(); } catch (e) { AF.toast(e.message, "error"); } };
    root.querySelector("#adm-login-form").onsubmit = async (e) => {
      e.preventDefault();
      try { await AF.auth.signInEmail(root.querySelector("#adm-em").value.trim(), root.querySelector("#adm-pw").value); }
      catch (err) { AF.toast(err.message, "error"); }
    };
  },

  renderUnauthorized(user) {
    const root = document.getElementById("admin-root");
    root.innerHTML = `
      <div class="adm-login-wrap">
        <div class="adm-login-card" style="text-align:center">
          <div style="font-size:40px">🛡️</div>
          <h1 style="font-size:22px;font-weight:900;margin-top:8px">Access Denied</h1>
          <p class="af-small af-muted af-mt-2">Signed in as <strong>${AF.esc(user.email || user.uid)}</strong>, without Admin privileges.</p>
          <div class="adm-alert af-mt-3" style="text-align:left">
            <strong>Your UID:</strong><br/>
            <code class="font-mono" style="word-break:break-all;color:#fff">${AF.esc(user.uid)}</code><br/><br/>
            Run <code class="font-mono">server/set-admin.js</code> OR set <code class="font-mono">admins/${AF.esc(user.uid)}: true</code> in Realtime Database.
          </div>
          <div class="af-wrap af-mt-3" style="justify-content:center">
            <button type="button" class="af-btn-red" id="unauth-out">Sign Out</button>
            <a href="firebase-connect.html" class="af-btn-ghost">Open Security Check</a>
          </div>
        </div>
      </div>`;
    root.querySelector("#unauth-out").onclick = () => AF.auth.signOut();
  },

  renderDashboard() {
    const root = document.getElementById("admin-root");
    const openReps = this.reports.filter(r => r.status === "open").length;
    const tabs = [
      ["analytics", "📊 Analytics"],
      ["brand",     "🎨 Brand & Theme"],
      ["home",      "🏠 Home & Layout"],
      ["content",   "🎬 Content & Episodes"],
      ["banners",   "🖼️ Hero Banners"],
      ["tax",       "🏷️ Genres & Languages"],
      ["ranks",     "🏆 Rank Points & Tiers"],
      ["users",     "👥 Users"],
      ["reports",   `⚑ Reports (${openReps})`],
      ["settings",  "⚙️ Site, Legal & Backup"]
    ];
    root.innerHTML = `
      <div class="adm-shell">
        <header class="adm-topbar">
          <div class="af-flex">
            <img src="${AF.safeUrl(this.pubSettings.logoUrl) || "icons/logo-main.svg"}" alt="${AF.esc(this.pubSettings.siteName)}" style="height:34px;width:auto" />
            <span class="af-chip af-chip-red">ADMIN</span>
          </div>
          <div class="af-wrap">
            ${this.pubSettings.publicSiteUrl ? `<a href="${AF.safeUrl(this.pubSettings.publicSiteUrl)}" target="_blank" rel="noopener noreferrer" class="af-btn-ghost af-btn-sm">Public Site ↗</a>` : ""}
            <a href="firebase-connect.html" class="af-btn-ghost af-btn-sm">Security Check</a>
            <button type="button" class="af-btn-red af-btn-sm" id="adm-out">Sign Out</button>
          </div>
        </header>
        <div class="adm-layout">
          <aside class="adm-side">
            ${tabs.map(([id, lbl]) => `<button type="button" class="adm-tab ${this.tab===id?"active":""}" data-at="${id}">${lbl}</button>`).join("")}
          </aside>
          <main id="adm-body" class="af-stack"></main>
        </div>
      </div>`;
    root.querySelector("#adm-out").onclick = () => AF.auth.signOut();
    root.querySelectorAll("[data-at]").forEach(b => b.onclick = () => {
      this.tab = b.dataset.at;
      this.editingId = null; this.draftSeasons = null; this.editingBannerId = null;
      this.renderDashboard();
    });
    const body = root.querySelector("#adm-body");
    const map = {
      analytics: () => this.tabAnalytics(body),
      brand:     () => this.tabBrand(body),
      home:      () => this.tabHome(body),
      content:   () => this.tabContent(body),
      banners:   () => this.tabBanners(body),
      tax:       () => this.tabTaxonomies(body),
      ranks:     () => this.tabRanks(body),
      users:     () => this.tabUsers(body),
      reports:   () => this.tabReports(body),
      settings:  () => this.tabSettings(body)
    };
    (map[this.tab] || map.analytics)();
  },

  // ---------------- 1. ANALYTICS ----------------
  tabAnalytics(body) {
    const pub = this.catalog.filter(x => x.published !== false).length;
    const totalRp = this.users.reduce((s, u) => s + (Number(u.xp) || 0), 0);
    const animeCnt = this.catalog.filter(x => x.category === "anime").length;
    const movieCnt = this.catalog.filter(x => x.type === "movie").length;
    const seriesCnt = this.catalog.filter(x => x.type === "series").length;
    body.innerHTML = `
      <div class="af-stat-grid">
        <div class="af-stat-card"><div class="af-stat-num">${this.users.length}</div><div class="af-stat-lbl">Total Users</div></div>
        <div class="af-stat-card"><div class="af-stat-num">${this.catalog.length}</div><div class="af-stat-lbl">Content (${pub} Published)</div></div>
        <div class="af-stat-card"><div class="af-stat-num" style="color:#ff6b73">${AF.formatXp(totalRp)}</div><div class="af-stat-lbl">Total RP Awarded</div></div>
        <div class="af-stat-card"><div class="af-stat-num">${this.reports.filter(r=>r.status==="open").length}</div><div class="af-stat-lbl">Open Reports</div></div>
      </div>
      <div class="adm-sec-box">
        <h3 style="font-size:17px;font-weight:800">Quick Edit Shortcuts</h3>
        <div class="af-wrap af-mt-2">
          <button type="button" class="af-btn-red af-btn-sm" data-jmp="brand">🎨 Edit Logo &amp; Brand Colors</button>
          <button type="button" class="af-btn-ghost af-btn-sm" data-jmp="content">🎬 Add Anime / Movie / Episodes</button>
          <button type="button" class="af-btn-ghost af-btn-sm" data-jmp="home">🏠 Edit Home Rows &amp; Bottom Dock</button>
          <button type="button" class="af-btn-ghost af-btn-sm" data-jmp="banners">🖼️ Hero Banners</button>
          <button type="button" class="af-btn-ghost af-btn-sm" data-jmp="ranks">🏆 Rank Points &amp; Tiers</button>
        </div>
        <div class="af-wrap af-mt-3">
          <span class="af-chip af-chip-red">Anime: ${animeCnt}</span>
          <span class="af-chip af-chip-silver">Movies: ${movieCnt}</span>
          <span class="af-chip af-chip-gold">Series: ${seriesCnt}</span>
          <span class="af-chip">Banners: ${this.banners.length}</span>
          <span class="af-chip">Genres: ${this.genres.length}</span>
          <span class="af-chip">Languages: ${(this.pubSettings.languages || []).length}</span>
        </div>
      </div>
      <div class="adm-ok">Verified Admin: <strong>${AF.esc(this.currentUser.email || this.currentUser.uid)}</strong>. Every change you save here syncs live to your main website via <code class="font-mono">/settings/public</code>, <code class="font-mono">/catalog</code>, <code class="font-mono">/banners</code>, and <code class="font-mono">/genres</code>.</div>`;
    body.querySelectorAll("[data-jmp]").forEach(b => b.onclick = () => { this.tab = b.dataset.jmp; this.renderDashboard(); });
  },

  // ---------------- 2. BRAND & THEME ----------------
  tabBrand(body) {
    const s = this.pubSettings;
    const f = s.features || {};
    body.innerHTML = `
      <form id="br-form" class="adm-sec-box af-stack">
        <h3 style="font-size:18px;font-weight:800">Brand Identity, Logos &amp; Theme Colors</h3>
        <div class="af-grid-3">
          <div><label class="af-label">Website Brand Name</label><input id="br-name" class="af-input" value="${AF.esc(s.siteName||"AYANFLIX")}" required /></div>
          <div><label class="af-label">Tagline</label><input id="br-tag" class="af-input" value="${AF.esc(s.tagline||"Watch Beyond Limits.")}" /></div>
          <div><label class="af-label">Splash Loader Subtext</label><input id="br-sp" class="af-input" value="${AF.esc(s.splashText||"WATCH BEYOND LIMITS.")}" /></div>
        </div>

        <div class="af-grid-2">
          <div>
            <label class="af-label">Main Navbar Logo (URL or Upload)</label>
            <div class="adm-img-row">
              <img id="pv-logo" class="adm-img-thumb wide" src="${AF.safeUrl(s.logoUrl)||"icons/logo-main.svg"}" alt="" />
              <input id="br-logo" class="af-input" style="flex:1;min-width:160px" value="${AF.esc(s.logoUrl||"icons/logo-main.svg")}" />
              <label class="adm-upload-btn">📤 Upload<input id="up-logo" type="file" accept="image/*" hidden /></label>
            </div>
          </div>
          <div>
            <label class="af-label">Compact / Loading Emblem (URL or Upload)</label>
            <div class="adm-img-row">
              <img id="pv-comp" class="adm-img-thumb" src="${AF.safeUrl(s.compactLogoUrl)||"icons/logo-compact.svg"}" alt="" />
              <input id="br-comp" class="af-input" style="flex:1;min-width:160px" value="${AF.esc(s.compactLogoUrl||"icons/logo-compact.svg")}" />
              <label class="adm-upload-btn">📤 Upload<input id="up-comp" type="file" accept="image/*" hidden /></label>
            </div>
          </div>
          <div>
            <label class="af-label">Favicon / Tab Icon (URL or Upload)</label>
            <div class="adm-img-row">
              <img id="pv-fav" class="adm-img-thumb" src="${AF.safeUrl(s.faviconUrl)||"icons/favicon.svg"}" alt="" />
              <input id="br-fav" class="af-input" style="flex:1;min-width:160px" value="${AF.esc(s.faviconUrl||"icons/favicon.svg")}" />
              <label class="adm-upload-btn">📤 Upload<input id="up-fav" type="file" accept="image/*" hidden /></label>
            </div>
          </div>
          <div>
            <label class="af-label">Default Hero Backdrop Thumbnail (URL or Upload)</label>
            <div class="adm-img-row">
              <img id="pv-hbg" class="adm-img-thumb wide" src="${AF.safeUrl(s.heroBgUrl)||"icons/hero-eclipse-bg.png"}" alt="" />
              <input id="br-hbg" class="af-input" style="flex:1;min-width:160px" value="${AF.esc(s.heroBgUrl||"icons/hero-eclipse-bg.png")}" />
              <label class="adm-upload-btn">📤 Upload<input id="up-hbg" type="file" accept="image/*" hidden /></label>
            </div>
          </div>
        </div>

        <div class="af-stat-grid">
          <div><label class="af-label">Primary Accent Color</label><input id="br-c1" type="color" value="${AF.esc(s.accentColor||"#E50914")}" style="width:100%;height:40px;border-radius:8px;cursor:pointer" /></div>
          <div><label class="af-label">Dark Secondary Accent</label><input id="br-c2" type="color" value="${AF.esc(s.crimsonColor||"#8B0000")}" style="width:100%;height:40px;border-radius:8px;cursor:pointer" /></div>
          <div><label class="af-label">Background Color</label><input id="br-c3" type="color" value="${AF.esc(s.bgColor||"#080808")}" style="width:100%;height:40px;border-radius:8px;cursor:pointer" /></div>
          <div><label class="af-label">Card Surface Color</label><input id="br-c4" type="color" value="${AF.esc(s.surfaceColor||"#111111")}" style="width:100%;height:40px;border-radius:8px;cursor:pointer" /></div>
        </div>

        <div class="af-grid-2">
          <div>
            <label class="af-label">Festive Particle Theme</label>
            <select id="br-fest" class="af-select">
              ${[["off","Off (Default Blood Red Embers)"],["auto","Auto by Month"],["christmas","Christmas (Snow)"],["new-year","New Year (Gold & Red)"],["diwali","Diwali (Warm Embers)"],["holi","Holi (Colors)"],["eid-al-fitr","Eid al-Fitr (Moonlight)"],["halloween","Halloween (Orange & Violet)"]].map(([v,l])=>`<option value="${v}" ${(f.festiveForceId||"off")===v?"selected":""}>${l}</option>`).join("")}
            </select>
          </div>
        </div>

        <div class="af-wrap" style="gap:16px">
          <label class="af-flex af-small"><input type="checkbox" id="br-spl" ${f.splashLoader!==false?"checked":""} /> Splash Intro Loader</label>
          <label class="af-flex af-small"><input type="checkbox" id="br-pt" ${f.ambientParticles!==false?"checked":""} /> Ambient Particles</label>
          <label class="af-flex af-small"><input type="checkbox" id="br-arc" ${f.miniArcade!==false?"checked":""} /> Mini Arcade Games</label>
          <label class="af-flex af-small"><input type="checkbox" id="br-wt" ${f.watchTogether!==false?"checked":""} /> Watch Together Feature</label>
          <label class="af-flex af-small"><input type="checkbox" id="br-lb" ${f.leaderboard!==false?"checked":""} /> Rank Points &amp; Leaderboard</label>
        </div>

        <div class="af-wrap">
          <button type="submit" class="af-btn-red">Save Brand &amp; Theme Live</button>
          <button type="button" class="af-btn-ghost" id="br-reset-colors">Reset Default Colors</button>
        </div>
      </form>`;

    AF.bindImgUpload(body, "#up-logo", "#br-logo", "#pv-logo", 520, true);
    AF.bindImgUpload(body, "#up-comp", "#br-comp", "#pv-comp", 256, true);
    AF.bindImgUpload(body, "#up-fav",  "#br-fav",  "#pv-fav",  128, true);
    AF.bindImgUpload(body, "#up-hbg",  "#br-hbg",  "#pv-hbg",  960, false);

    body.querySelector("#br-reset-colors").onclick = () => {
      body.querySelector("#br-c1").value = "#E50914";
      body.querySelector("#br-c2").value = "#8B0000";
      body.querySelector("#br-c3").value = "#080808";
      body.querySelector("#br-c4").value = "#111111";
    };

    body.querySelector("#br-form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await this.saveSettingsPatch({
          siteName: body.querySelector("#br-name").value.trim() || "AYANFLIX",
          tagline: body.querySelector("#br-tag").value.trim(),
          splashText: body.querySelector("#br-sp").value.trim(),
          logoUrl: body.querySelector("#br-logo").value.trim(),
          compactLogoUrl: body.querySelector("#br-comp").value.trim(),
          faviconUrl: body.querySelector("#br-fav").value.trim(),
          heroBgUrl: body.querySelector("#br-hbg").value.trim(),
          accentColor: body.querySelector("#br-c1").value,
          crimsonColor: body.querySelector("#br-c2").value,
          bgColor: body.querySelector("#br-c3").value,
          surfaceColor: body.querySelector("#br-c4").value,
          features: {
            ...(this.pubSettings.features || {}),
            splashLoader: body.querySelector("#br-spl").checked,
            ambientParticles: body.querySelector("#br-pt").checked,
            miniArcade: body.querySelector("#br-arc").checked,
            watchTogether: body.querySelector("#br-wt").checked,
            leaderboard: body.querySelector("#br-lb").checked,
            festiveForceId: body.querySelector("#br-fest").value
          }
        }, "Brand, Logos & Theme updated live!");
        this.renderDashboard();
      } catch (err) { AF.toast(err.message, "error"); }
    };
  },

  // ---------------- 3. HOME, TILES, SECTIONS & MOBILE BOTTOM DOCK ----------------
  tabHome(body) {
    const s = this.pubSettings;
    const he = s.heroEmpty || AF.DEFAULT_CONFIG.heroEmpty;
    const hs = s.homeSections || AF.DEFAULT_CONFIG.homeSections;
    const tiles = Array.isArray(s.tripleTiles) && s.tripleTiles.length === 3 ? s.tripleTiles : AF.DEFAULT_CONFIG.tripleTiles;
    const dock = Array.isArray(s.mobileDock) && s.mobileDock.length === 5 ? s.mobileDock : AF.DEFAULT_CONFIG.mobileDock;

    const secMeta = [
      ["tripleTiles", "3 Category Shortcut Tiles"],
      ["rpStrip", "Rank Points Daily Bonus Strip"],
      ["continueWatching", "Continue Watching Row"],
      ["trending", "Trending Now Row"],
      ["popularAnime", "Popular Anime Row"],
      ["recentlyAdded", "Recently Added Row"],
      ["animeMovies", "Anime Movies Row"],
      ["popularSeries", "Popular Series Row"],
      ["topRated", "Top Rated Row"],
      ["recommended", "Recommended For You Row"],
      ["newEpisodes", "New Episodes Row"],
      ["watchlist", "Your Watchlist Row"],
      ["languages", "Languages & Audio Cards"],
      ["miniArcade", "Mini Arcade (5 Games)"]
    ];

    const routeOpts = [
      ["home", "Home", "#/home", "home"],
      ["anime", "Anime", "#/category/anime", "anime"],
      ["trending", "Hot / Trending", "#/trending", "trending"],
      ["leaderboard", "Ranks (RP)", "#/leaderboard", "trophy"],
      ["movies", "Movies", "#/movies", "movies"],
      ["series", "Series", "#/category/series", "series"],
      ["genres", "Genres", "#/genres", "genres"],
      ["watchlist", "My List", "#/watchlist", "list"],
      ["watch-together", "Watch Together", "#/watch-together", "together"],
      ["profile", "Profile", "#/profile", "profile"]
    ];

    body.innerHTML = `
      <form id="hm-form" class="af-stack">
        <div class="adm-sec-box af-stack">
          <h3 style="font-size:18px;font-weight:800">Default Hero Text (Shown When No Banners Exist)</h3>
          <div class="af-grid-3">
            <div><label class="af-label">Top Badge</label><input id="he-b" class="af-input" value="${AF.esc(he.badge||"")}" /></div>
            <div><label class="af-label">Heading (White)</label><input id="he-t" class="af-input" value="${AF.esc(he.title||"")}" /></div>
            <div><label class="af-label">Heading Highlight (Red)</label><input id="he-h" class="af-input" value="${AF.esc(he.highlight||"")}" /></div>
          </div>
          <div><label class="af-label">Hero Description</label><textarea id="he-d" rows="2" class="af-textarea">${AF.esc(he.desc||"")}</textarea></div>
          <div class="af-grid-2">
            <div><label class="af-label">Primary Button Text &amp; Link</label><div class="af-flex"><input id="he-c1" class="af-input" value="${AF.esc(he.cta1Text||"")}" /><input id="he-c1h" class="af-input font-mono" value="${AF.esc(he.cta1Href||"#/search")}" /></div></div>
            <div><label class="af-label">Secondary Button Text &amp; Link</label><div class="af-flex"><input id="he-c2" class="af-input" value="${AF.esc(he.cta2Text||"")}" /><input id="he-c2h" class="af-input font-mono" value="${AF.esc(he.cta2Href||"#/watch-together")}" /></div></div>
          </div>
        </div>

        <div class="adm-sec-box af-stack">
          <h3 style="font-size:18px;font-weight:800">3 Category Shortcut Tiles Below Hero</h3>
          ${tiles.map((t, i) => `
            <div class="adm-ep-card">
              <strong class="af-small">Tile #${i + 1}</strong>
              <div class="af-grid-3">
                <div><label class="af-label">Badge</label><input class="af-input" data-tt-b="${i}" value="${AF.esc(t.badge||"")}" /></div>
                <div><label class="af-label">Title</label><input class="af-input" data-tt-t="${i}" value="${AF.esc(t.title||"")}" /></div>
                <div><label class="af-label">Link</label><input class="af-input font-mono" data-tt-h="${i}" value="${AF.esc(t.href||"")}" /></div>
              </div>
              <div><label class="af-label">Subtitle</label><input class="af-input" data-tt-s="${i}" value="${AF.esc(t.subtitle||"")}" /></div>
            </div>`).join("")}
        </div>

        <div class="adm-sec-box af-stack">
          <h3 style="font-size:18px;font-weight:800">Homepage Sections (Show / Hide)</h3>
          <div class="af-grid-2">
            ${secMeta.map(([k, lbl]) => `<label class="af-flex af-small" style="padding:8px 10px;border-radius:10px;background:#161616;border:1px solid #262626"><input type="checkbox" data-hs="${k}" ${hs[k]!==false?"checked":""} /> ${lbl}</label>`).join("")}
          </div>
        </div>

        <div class="adm-sec-box af-stack">
          <h3 style="font-size:18px;font-weight:800">Mobile Bottom Navigation Dock (5 Slots — Slot #3 is Elevated Center!)</h3>
          <p class="af-small af-muted">Default setup: <strong>Anime | Hot | Home (Center) | Ranks (RP) | Movies</strong>. Swap any tab here anytime.</p>
          <div class="af-stack">
            ${dock.map((d, i) => `
              <div class="af-grid-3" style="padding:10px;border-radius:10px;background:#151515;border:1px solid ${i===2?"#E50914":"#262626"}">
                <div><label class="af-label">Slot #${i+1} ${i===2?"(CENTER)":""}</label><select class="af-select" data-dk-r="${i}">${routeOpts.map(([id,nm,hr,ic])=>`<option value="${id}|${hr}|${ic}" ${d.id===id?"selected":""}>${nm}</option>`).join("")}</select></div>
                <div><label class="af-label">Display Label</label><input class="af-input" data-dk-l="${i}" value="${AF.esc(d.label||"")}" /></div>
                <div style="display:flex;align-items:flex-end"><span class="af-chip ${i===2?"af-chip-red":""}">${i===2?"Elevated Center FAB":i===3?"Beside Home":"Standard Slot"}</span></div>
              </div>`).join("")}
          </div>
        </div>

        <button type="submit" class="af-btn-red" style="width:fit-content">Save Home &amp; Layout Live</button>
      </form>`;

    body.querySelector("#hm-form").onsubmit = async (e) => {
      e.preventDefault();
      const homeSections = {};
      body.querySelectorAll("[data-hs]").forEach(cb => { homeSections[cb.dataset.hs] = cb.checked; });
      const tripleTiles = [0, 1, 2].map(i => ({
        badge: body.querySelector(`[data-tt-b="${i}"]`).value.trim(),
        title: body.querySelector(`[data-tt-t="${i}"]`).value.trim(),
        subtitle: body.querySelector(`[data-tt-s="${i}"]`).value.trim(),
        href: body.querySelector(`[data-tt-h="${i}"]`).value.trim() || "#/home",
        chipCls: tiles[i].chipCls || (i===0?"af-chip-red":i===1?"af-chip-silver":"af-chip-gold")
      }));
      const mobileDock = [0, 1, 2, 3, 4].map(i => {
        const [id, href, icon] = body.querySelector(`[data-dk-r="${i}"]`).value.split("|");
        const label = body.querySelector(`[data-dk-l="${i}"]`).value.trim() || id;
        return { id, label, href, icon, center: i === 2 };
      });
      try {
        await this.saveSettingsPatch({
          heroEmpty: {
            badge: body.querySelector("#he-b").value.trim(),
            title: body.querySelector("#he-t").value.trim(),
            highlight: body.querySelector("#he-h").value.trim(),
            desc: body.querySelector("#he-d").value.trim(),
            cta1Text: body.querySelector("#he-c1").value.trim(),
            cta1Href: body.querySelector("#he-c1h").value.trim(),
            cta2Text: body.querySelector("#he-c2").value.trim(),
            cta2Href: body.querySelector("#he-c2h").value.trim()
          },
          tripleTiles, homeSections, mobileDock
        }, "Home layout & Bottom Dock updated live!");
      } catch (err) { AF.toast(err.message, "error"); }
    };
  },

  // ---------------- 4. CONTENT, SEASONS & FULL EPISODES MANAGER ----------------
  tabContent(body) {
    const ed = this.editingId ? this.catalog.find(x => x.id === this.editingId) : null;
    if (!this.draftSeasons) {
      if (ed && Array.isArray(ed.seasons) && ed.seasons.length) {
        this.draftSeasons = JSON.parse(JSON.stringify(ed.seasons));
      } else {
        this.draftSeasons = [{ number: 1, title: "Season 1", episodes: [{ number: 1, title: "Episode 1", description: "", thumbnail: "", duration: 1440, videoUrl: "", qualities: {}, subtitles: [] }] }];
      }
    }

    const paintSeasons = () => {
      const box = body.querySelector("#ep-editor-root");
      if (!box) return;
      box.innerHTML = this.draftSeasons.map((sn, si) => `
        <div class="adm-ep-card" style="border-color:rgba(229,9,20,0.35)">
          <div class="af-row">
            <div class="af-flex" style="flex:1">
              <strong style="color:#E50914">Season ${sn.number}</strong>
              <input class="af-input" style="max-width:220px;padding:6px 10px" data-sn-t="${si}" value="${AF.esc(sn.title||"Season "+sn.number)}" />
            </div>
            <div class="af-flex">
              <button type="button" class="af-btn-ghost af-btn-sm" data-add-ep="${si}">+ Add Episode</button>
              ${this.draftSeasons.length > 1 ? `<button type="button" class="af-btn-red af-btn-sm" data-del-sn="${si}">Remove Season</button>` : ""}
            </div>
          </div>
          <div class="af-stack" style="margin-top:6px">
            ${(sn.episodes || []).map((ep, ei) => `
              <div style="padding:12px;border-radius:10px;background:#0e0e0e;border:1px solid #262626" class="af-stack">
                <div class="af-row">
                  <strong class="af-small">EP ${ep.number}</strong>
                  ${(sn.episodes.length > 1) ? `<button type="button" class="af-small" style="color:#ff6b73" data-del-ep="${si}:${ei}">Remove EP</button>` : ""}
                </div>
                <div class="af-grid-3">
                  <div><label class="af-label">Episode Title</label><input class="af-input" data-ep="${si}:${ei}:title" value="${AF.esc(ep.title||"")}" /></div>
                  <div><label class="af-label">Duration (min)</label><input type="number" class="af-input" data-ep="${si}:${ei}:dur" value="${Math.round((ep.duration||1440)/60)}" /></div>
                  <div><label class="af-label">Subtitle VTT URL (optional)</label><input class="af-input font-mono" data-ep="${si}:${ei}:sub" value="${AF.esc(ep.subtitles?.[0]?.url||"")}" placeholder="https://.../sub.vtt" /></div>
                </div>
                <div>
                  <label class="af-label">Episode Thumbnail (URL or Upload)</label>
                  <div class="adm-img-row">
                    <img id="ep-pv-${si}-${ei}" class="adm-img-thumb wide" src="${AF.safeUrl(ep.thumbnail)||"icons/hero-eclipse-bg.png"}" alt="" />
                    <input id="ep-th-${si}-${ei}" class="af-input" style="flex:1;min-width:150px" data-ep="${si}:${ei}:thumbnail" value="${AF.esc(ep.thumbnail||"")}" placeholder="https://..." />
                    <label class="adm-upload-btn">📤 Upload<input id="ep-up-${si}-${ei}" type="file" accept="image/*" hidden /></label>
                  </div>
                </div>
                <div class="af-grid-2">
                  <div><label class="af-label">Video URL (MP4/WebM/HTTPS Embed)</label><input class="af-input font-mono" data-ep="${si}:${ei}:videoUrl" value="${AF.esc(ep.videoUrl||"")}" placeholder="https://..." /></div>
                  <div><label class="af-label">Description</label><input class="af-input" data-ep="${si}:${ei}:description" value="${AF.esc(ep.description||"")}" /></div>
                </div>
                <div class="af-grid-3">
                  <div><label class="af-label">480p URL (opt)</label><input class="af-input font-mono" data-ep="${si}:${ei}:q480" value="${AF.esc(ep.qualities?.["480p"]||"")}" /></div>
                  <div><label class="af-label">720p URL (opt)</label><input class="af-input font-mono" data-ep="${si}:${ei}:q720" value="${AF.esc(ep.qualities?.["720p"]||"")}" /></div>
                  <div><label class="af-label">1080p URL (opt)</label><input class="af-input font-mono" data-ep="${si}:${ei}:q1080" value="${AF.esc(ep.qualities?.["1080p"]||"")}" /></div>
                </div>
              </div>`).join("")}
          </div>
        </div>`).join("");

      box.querySelectorAll("[data-sn-t]").forEach(el => el.oninput = () => { this.draftSeasons[Number(el.dataset.snT)].title = el.value; });
      box.querySelectorAll("[data-ep]").forEach(el => el.oninput = () => {
        const [si, ei, field] = el.dataset.ep.split(":");
        const ep = this.draftSeasons[Number(si)].episodes[Number(ei)];
        if (field === "dur") ep.duration = Math.max(1, Number(el.value || 24)) * 60;
        else if (field === "sub") ep.subtitles = el.value.trim() ? [{ label: "English", lang: "en", url: el.value.trim() }] : [];
        else if (field === "q480" || field === "q720" || field === "q1080") {
          ep.qualities = ep.qualities || {};
          const k = field === "q480" ? "480p" : field === "q720" ? "720p" : "1080p";
          if (el.value.trim()) ep.qualities[k] = el.value.trim(); else delete ep.qualities[k];
        } else ep[field] = el.value;
      });
      this.draftSeasons.forEach((sn, si) => (sn.episodes || []).forEach((ep, ei) => {
        AF.bindImgUpload(box, `#ep-up-${si}-${ei}`, `#ep-th-${si}-${ei}`, `#ep-pv-${si}-${ei}`, 480, false);
        const f = box.querySelector(`#ep-up-${si}-${ei}`);
        if (f) f.addEventListener("change", () => setTimeout(() => { ep.thumbnail = box.querySelector(`#ep-th-${si}-${ei}`).value; }, 450));
      }));
      box.querySelectorAll("[data-add-ep]").forEach(b => b.onclick = () => {
        const sn = this.draftSeasons[Number(b.dataset.addEp)];
        sn.episodes.push({ number: sn.episodes.length + 1, title: `Episode ${sn.episodes.length + 1}`, description: "", thumbnail: "", duration: 1440, videoUrl: "", qualities: {}, subtitles: [] });
        paintSeasons();
      });
      box.querySelectorAll("[data-del-ep]").forEach(b => b.onclick = () => {
        const [si, ei] = b.dataset.delEp.split(":").map(Number);
        this.draftSeasons[si].episodes.splice(ei, 1);
        this.draftSeasons[si].episodes.forEach((e, k) => { e.number = k + 1; });
        paintSeasons();
      });
      box.querySelectorAll("[data-del-sn]").forEach(b => b.onclick = () => {
        this.draftSeasons.splice(Number(b.dataset.delSn), 1);
        this.draftSeasons.forEach((s, k) => { s.number = k + 1; });
        paintSeasons();
      });
    };

    body.innerHTML = `
      <form id="c-form" class="adm-sec-box af-stack">
        <div class="af-row">
          <h3 style="font-size:18px;font-weight:800">${ed ? "Edit Content: " + AF.esc(ed.title) : "Add Anime / Movie / Series"}</h3>
          ${ed ? `<button type="button" class="af-btn-ghost af-btn-sm" id="c-cancel">Cancel Edit</button>` : ""}
        </div>
        <div class="af-grid-3">
          <div><label class="af-label">Title</label><input id="ct-title" class="af-input" value="${AF.esc(ed?.title||"")}" required /></div>
          <div><label class="af-label">Category</label><select id="ct-cat" class="af-select"><option value="anime" ${ed?.category==="anime"?"selected":""}>Anime</option><option value="movie" ${ed?.category==="movie"?"selected":""}>Movie</option><option value="series" ${ed?.category==="series"?"selected":""}>Web / TV Series</option></select></div>
          <div><label class="af-label">Type</label><select id="ct-type" class="af-select"><option value="series" ${ed?.type==="series"?"selected":""}>Series</option><option value="movie" ${ed?.type==="movie"?"selected":""}>Movie</option></select></div>
        </div>
        <div class="af-grid-3">
          <div><label class="af-label">Card Badge (e.g. HD, NEW, DUB)</label><input id="ct-badge" class="af-input" value="${AF.esc(ed?.badge||"HD")}" /></div>
          <div><label class="af-label">Release Year</label><input id="ct-year" type="number" class="af-input" value="${ed?.year||2026}" /></div>
          <div><label class="af-label">Rating (0-10)</label><input id="ct-rate" type="number" step="0.1" max="10" class="af-input" value="${ed?.rating||8.5}" /></div>
        </div>
        <div class="af-grid-3">
          <div><label class="af-label">Status</label><select id="ct-stat" class="af-select"><option value="Ongoing" ${ed?.status==="Ongoing"?"selected":""}>Ongoing</option><option value="Completed" ${ed?.status==="Completed"?"selected":""}>Completed</option><option value="Movie" ${ed?.status==="Movie"?"selected":""}>Movie</option></select></div>
          <div><label class="af-label">Genres (comma separated)</label><input id="ct-gen" class="af-input" value="${AF.esc((ed?.genres||["Action","Anime"]).join(", "))}" /></div>
          <div><label class="af-label">Languages (comma separated)</label><input id="ct-lang" class="af-input" value="${AF.esc((ed?.languages||["hindi","english","japanese"]).join(", "))}" /></div>
        </div>
        <div class="af-grid-2">
          <div>
            <label class="af-label">Poster Thumbnail (URL or Upload)</label>
            <div class="adm-img-row">
              <img id="pv-pos" class="adm-img-thumb" src="${AF.safeUrl(ed?.poster)||"icons/favicon.svg"}" alt="" />
              <input id="ct-pos" class="af-input" style="flex:1;min-width:150px" value="${AF.esc(ed?.poster||"")}" placeholder="https://..." />
              <label class="adm-upload-btn">📤 Upload<input id="up-pos" type="file" accept="image/*" hidden /></label>
            </div>
          </div>
          <div>
            <label class="af-label">Backdrop Thumbnail (URL or Upload)</label>
            <div class="adm-img-row">
              <img id="pv-bg" class="adm-img-thumb wide" src="${AF.safeUrl(ed?.backdrop)||"icons/hero-eclipse-bg.png"}" alt="" />
              <input id="ct-bg" class="af-input" style="flex:1;min-width:150px" value="${AF.esc(ed?.backdrop||"")}" placeholder="https://..." />
              <label class="adm-upload-btn">📤 Upload<input id="up-bg" type="file" accept="image/*" hidden /></label>
            </div>
          </div>
        </div>
        <div class="af-grid-2">
          <div><label class="af-label">Cast &amp; Creators</label><input id="ct-cast" class="af-input" value="${AF.esc(ed?.cast||"")}" /></div>
          <div><label class="af-label">Trailer URL (optional HTTPS)</label><input id="ct-tr" class="af-input font-mono" value="${AF.esc(ed?.trailerUrl||"")}" /></div>
        </div>
        <div><label class="af-label">Synopsis</label><textarea id="ct-syn" rows="2" class="af-textarea">${AF.esc(ed?.synopsis||"")}</textarea></div>

        <div class="af-row af-mt-2">
          <h4 style="font-size:16px;font-weight:800">Seasons &amp; Episodes Manager</h4>
          <button type="button" class="af-btn-ghost af-btn-sm" id="add-season">+ Add Season</button>
        </div>
        <div id="ep-editor-root" class="af-stack"></div>

        <div class="af-wrap">
          <label class="af-flex af-small"><input type="checkbox" id="ct-pub" ${ed?.published!==false?"checked":""} /> Published (visible on public site)</label>
          <label class="af-flex af-small"><input type="checkbox" id="ct-feat" ${ed?.featured?"checked":""} /> Featured in Hero</label>
        </div>
        <div><button type="submit" class="af-btn-red">${ed ? "Save Changes" : "+ Publish Content"}</button></div>
      </form>

      <div class="adm-sec-box">
        <h3 style="font-size:17px;font-weight:800;margin-bottom:10px">All Content (${this.catalog.length})</h3>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Poster</th><th>Title</th><th>Type</th><th>Visibility</th><th>Actions</th></tr></thead>
            <tbody>
              ${this.catalog.length ? this.catalog.map(x => `
                <tr>
                  <td><img src="${AF.safeUrl(x.poster)||"icons/favicon.svg"}" class="adm-img-thumb" style="width:36px;height:50px" alt="" /></td>
                  <td><strong>${AF.esc(x.title)}</strong><div class="af-small af-dim">${x.year||""} • ${(x.seasons||[]).length}S • ${x.featured?"★ Featured":""}</div></td>
                  <td><span class="af-chip">${AF.esc(x.category)} / ${AF.esc(x.type)}</span></td>
                  <td><button type="button" class="af-chip ${x.published!==false?"af-chip-green":"af-chip-silver"}" data-vis="${AF.esc(x.id)}">${x.published!==false?"Published":"Draft"}</button></td>
                  <td><div class="af-flex"><button type="button" class="af-btn-ghost af-btn-sm" data-ed="${AF.esc(x.id)}">Edit</button><button type="button" class="af-btn-red af-btn-sm" data-del="${AF.esc(x.id)}">Delete</button></div></td>
                </tr>`).join("") : `<tr><td colspan="5" style="text-align:center;color:#A0A0A0;padding:24px">0 content items yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;

    AF.bindImgUpload(body, "#up-pos", "#ct-pos", "#pv-pos", 420, false);
    AF.bindImgUpload(body, "#up-bg",  "#ct-bg",  "#pv-bg",  920, false);
    paintSeasons();

    body.querySelector("#add-season").onclick = () => {
      this.draftSeasons.push({ number: this.draftSeasons.length + 1, title: `Season ${this.draftSeasons.length + 1}`, episodes: [{ number: 1, title: "Episode 1", description: "", thumbnail: "", duration: 1440, videoUrl: "", qualities: {}, subtitles: [] }] });
      paintSeasons();
    };
    const cnl = body.querySelector("#c-cancel");
    if (cnl) cnl.onclick = () => { this.editingId = null; this.draftSeasons = null; this.renderDashboard(); };

    body.querySelector("#c-form").onsubmit = async (e) => {
      e.preventDefault();
      this.draftSeasons.forEach((sn, si) => (sn.episodes || []).forEach((ep, ei) => {
        const th = body.querySelector(`#ep-th-${si}-${ei}`);
        if (th) ep.thumbnail = th.value.trim();
      }));
      const title = body.querySelector("#ct-title").value.trim();
      const id = ed ? ed.id : (title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "item") + "-" + Date.now().toString(36).slice(-4);
      const obj = {
        id, title,
        category: body.querySelector("#ct-cat").value,
        type: body.querySelector("#ct-type").value,
        badge: body.querySelector("#ct-badge").value.trim() || "HD",
        year: Number(body.querySelector("#ct-year").value || 2026),
        rating: Number(body.querySelector("#ct-rate").value || 8.5),
        status: body.querySelector("#ct-stat").value,
        genres: body.querySelector("#ct-gen").value.split(",").map(s=>s.trim()).filter(Boolean),
        languages: body.querySelector("#ct-lang").value.split(",").map(s=>s.trim().toLowerCase()).filter(Boolean),
        poster: body.querySelector("#ct-pos").value.trim(),
        backdrop: body.querySelector("#ct-bg").value.trim(),
        cast: body.querySelector("#ct-cast").value.trim(),
        trailerUrl: body.querySelector("#ct-tr").value.trim(),
        synopsis: body.querySelector("#ct-syn").value.trim(),
        published: body.querySelector("#ct-pub").checked,
        featured: body.querySelector("#ct-feat").checked,
        createdAt: ed?.createdAt || Date.now(),
        seasons: this.draftSeasons
      };
      try {
        await AF.db.adminSaveItem(obj);
        AF.toast("Content & episodes saved live!", "success");
        this.editingId = null; this.draftSeasons = null;
        await this.loadData(); this.renderDashboard();
      } catch (err) { AF.toast(err.message, "error"); }
    };

    body.querySelectorAll("[data-vis]").forEach(b => b.onclick = async () => {
      const it = this.catalog.find(x => x.id === b.dataset.vis); if (!it) return;
      it.published = !(it.published !== false);
      try { await AF.db.adminSaveItem(it); await this.loadData(); this.renderDashboard(); } catch (e) { AF.toast(e.message, "error"); }
    });
    body.querySelectorAll("[data-ed]").forEach(b => b.onclick = () => {
      this.editingId = b.dataset.ed; this.draftSeasons = null; this.renderDashboard(); window.scrollTo(0, 0);
    });
    body.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
      if (!confirm("Delete this title permanently?")) return;
      try { await AF.db.adminDeleteItem(b.dataset.del); AF.toast("Deleted!", "info"); await this.loadData(); this.renderDashboard(); } catch (e) { AF.toast(e.message, "error"); }
    });
  },

  // ---------------- 5. HERO BANNERS (With Upload + Edit!) ----------------
  tabBanners(body) {
    const ed = this.editingBannerId ? this.banners.find(b => b.id === this.editingBannerId) : null;
    body.innerHTML = `
      <form id="b-form" class="adm-sec-box af-stack">
        <div class="af-row">
          <h3 style="font-size:18px;font-weight:800">${ed ? "Edit Banner: " + AF.esc(ed.title) : "Add Hero Banner"}</h3>
          ${ed ? `<button type="button" class="af-btn-ghost af-btn-sm" id="b-cancel">Cancel</button>` : ""}
        </div>
        <div class="af-grid-2">
          <div><label class="af-label">Banner Title</label><input id="bn-t" class="af-input" value="${AF.esc(ed?.title||"")}" required /></div>
          <div><label class="af-label">Target Content ID (optional)</label><input id="bn-id" class="af-input font-mono" value="${AF.esc(ed?.targetId||"")}" placeholder="content-id" /></div>
        </div>
        <div class="af-grid-3">
          <div><label class="af-label">Year</label><input id="bn-y" class="af-input" value="${AF.esc(ed?.year||"2026")}" /></div>
          <div><label class="af-label">Rating</label><input id="bn-r" class="af-input" value="${AF.esc(ed?.rating||"9.0")}" /></div>
          <div><label class="af-label">Genre Label</label><input id="bn-g" class="af-input" value="${AF.esc(ed?.genre||"Action • Anime")}" /></div>
        </div>
        <div>
          <label class="af-label">Banner Thumbnail / Backdrop (URL or Upload)</label>
          <div class="adm-img-row">
            <img id="pv-bn" class="adm-img-thumb wide" src="${AF.safeUrl(ed?.imageUrl)||"icons/hero-eclipse-bg.png"}" alt="" />
            <input id="bn-img" class="af-input" style="flex:1;min-width:160px" value="${AF.esc(ed?.imageUrl||"")}" placeholder="https://..." required />
            <label class="adm-upload-btn">📤 Upload<input id="up-bn" type="file" accept="image/*" hidden /></label>
          </div>
        </div>
        <div><label class="af-label">Description</label><textarea id="bn-d" rows="2" class="af-textarea">${AF.esc(ed?.description||"")}</textarea></div>
        <button type="submit" class="af-btn-red" style="width:fit-content">${ed ? "Save Banner" : "+ Add Hero Banner"}</button>
      </form>
      <div class="adm-sec-box af-stack">
        <h3 style="font-size:17px;font-weight:800">Active Banners (${this.banners.length})</h3>
        ${this.banners.length ? this.banners.map(b => `
          <div class="af-row" style="padding:10px 0;border-bottom:1px solid #222">
            <div class="af-flex">
              <img src="${AF.safeUrl(b.imageUrl)||"icons/hero-eclipse-bg.png"}" class="adm-img-thumb wide" alt="" />
              <div><strong>${AF.esc(b.title)}</strong><div class="af-small af-dim">${AF.esc(b.genre||"")} ${b.year?"• "+AF.esc(b.year):""}</div></div>
            </div>
            <div class="af-flex">
              <button type="button" class="af-btn-ghost af-btn-sm" data-bed="${AF.esc(b.id)}">Edit</button>
              <button type="button" class="af-btn-red af-btn-sm" data-bdel="${AF.esc(b.id)}">Remove</button>
            </div>
          </div>`).join("") : `<p class="af-small af-muted">0 custom banners configured.</p>`}
      </div>`;

    AF.bindImgUpload(body, "#up-bn", "#bn-img", "#pv-bn", 960, false);
    const bc = body.querySelector("#b-cancel"); if (bc) bc.onclick = () => { this.editingBannerId = null; this.renderDashboard(); };

    body.querySelector("#b-form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await AF.db.adminSaveBanner({
          id: ed ? ed.id : "bn_" + Date.now().toString(36),
          title: body.querySelector("#bn-t").value.trim(),
          targetId: body.querySelector("#bn-id").value.trim(),
          year: body.querySelector("#bn-y").value.trim(),
          rating: body.querySelector("#bn-r").value.trim(),
          genre: body.querySelector("#bn-g").value.trim(),
          imageUrl: body.querySelector("#bn-img").value.trim(),
          description: body.querySelector("#bn-d").value.trim()
        });
        AF.toast("Banner saved!", "success");
        this.editingBannerId = null;
        await this.loadData(); this.renderDashboard();
      } catch (err) { AF.toast(err.message, "error"); }
    };
    body.querySelectorAll("[data-bed]").forEach(b => b.onclick = () => { this.editingBannerId = b.dataset.bed; this.renderDashboard(); window.scrollTo(0,0); });
    body.querySelectorAll("[data-bdel]").forEach(b => b.onclick = async () => {
      try { await AF.db.adminDeleteBanner(b.dataset.bdel); await this.loadData(); this.renderDashboard(); } catch (e) { AF.toast(e.message, "error"); }
    });
  },

  // ---------------- 6. GENRES & LANGUAGES ----------------
  tabTaxonomies(body) {
    const langs = Array.isArray(this.pubSettings.languages) && this.pubSettings.languages.length ? this.pubSettings.languages : AF.DEFAULT_LANGUAGES;
    body.innerHTML = `
      <form id="g-form" class="adm-sec-box af-stack">
        <h3 style="font-size:18px;font-weight:800">Genres Manager</h3>
        <textarea id="gn-txt" rows="3" class="af-textarea">${AF.esc(this.genres.join(", "))}</textarea>
        <p class="af-small af-dim">Comma-separated genres shown across #/genres &amp; filters.</p>
        <button type="submit" class="af-btn-red" style="width:fit-content">Save Genres</button>
      </form>

      <div class="adm-sec-box af-stack">
        <div class="af-row"><h3 style="font-size:18px;font-weight:800">Languages &amp; Audio Cards (${langs.length})</h3><button type="button" class="af-btn-ghost af-btn-sm" id="lg-add">+ Add Language</button></div>
        <div id="lg-rows" class="af-stack">
          ${langs.map((l, i) => `
            <div class="adm-ep-card" style="padding:10px">
              <div class="af-grid-3">
                <div><label class="af-label">Name</label><input class="af-input" data-lg="${i}:name" value="${AF.esc(l.name)}" /></div>
                <div><label class="af-label">Native Script</label><input class="af-input" data-lg="${i}:native" value="${AF.esc(l.native)}" /></div>
                <div><label class="af-label">Code (slug)</label><input class="af-input font-mono" data-lg="${i}:code" value="${AF.esc(l.code)}" /></div>
                <div><label class="af-label">Label (Dubbed/Sub)</label><input class="af-input" data-lg="${i}:count" value="${AF.esc(l.count||"Dubbed")}" /></div>
                <div><label class="af-label">Accent Color</label><input type="color" data-lg="${i}:accent" value="${AF.esc(l.accent||"#ff6b73")}" style="width:100%;height:38px" /></div>
                <div style="display:flex;align-items:flex-end"><button type="button" class="af-btn-red af-btn-sm" data-lg-del="${i}">Remove</button></div>
              </div>
            </div>`).join("")}
        </div>
        <button type="button" class="af-btn-red" id="lg-save" style="width:fit-content">Save Languages Live</button>
      </div>`;

    let draftLangs = JSON.parse(JSON.stringify(langs));
    body.querySelector("#g-form").onsubmit = async (e) => {
      e.preventDefault();
      const arr = body.querySelector("#gn-txt").value.split(",").map(s=>s.trim()).filter(Boolean);
      try {
        await AF.db.adminSaveGenres(arr);
        await this.saveSettingsPatch({ genres: arr }, "Genres saved live!");
        this.genres = arr;
      } catch (err) { AF.toast(err.message, "error"); }
    };
    body.querySelectorAll("[data-lg]").forEach(el => el.oninput = () => {
      const [i, k] = el.dataset.lg.split(":");
      draftLangs[Number(i)][k] = el.value;
    });
    body.querySelectorAll("[data-lg-del]").forEach(b => b.onclick = async () => {
      draftLangs.splice(Number(b.dataset.lgDel), 1);
      await this.saveSettingsPatch({ languages: draftLangs }, "Language removed!");
      this.renderDashboard();
    });
    body.querySelector("#lg-add").onclick = async () => {
      draftLangs.push({ name: "New Language", native: "Language", code: "lang-" + Date.now().toString(36).slice(-3), count: "Dubbed", accent: "#E50914" });
      await this.saveSettingsPatch({ languages: draftLangs }, "Language added!");
      this.renderDashboard();
    };
    body.querySelector("#lg-save").onclick = async () => {
      try { await this.saveSettingsPatch({ languages: draftLangs }, "Languages saved live!"); }
      catch (err) { AF.toast(err.message, "error"); }
    };
  },

  // ---------------- 7. RANK POINTS & 14 TIER CUSTOMIZER ----------------
  tabRanks(body) {
    const r = (this.pubSettings && this.pubSettings.xpRules) || AF.DEFAULT_CONFIG.xpRules;
    const effTiers = AF.getEffectiveTiers();
    body.innerHTML = `
      <form id="rp-rules-form" class="adm-sec-box af-stack">
        <h3 style="font-size:18px;font-weight:800">Rank Points (RP) Rules</h3>
        <div class="af-grid-3">
          <div><label class="af-label">Watch Episode (+RP)</label><input id="rr-ep" type="number" min="0" class="af-input" value="${r.xpPerComplete ?? 120}" /></div>
          <div><label class="af-label">Daily Check-In (+RP)</label><input id="rr-day" type="number" min="0" class="af-input" value="${r.xpPerDailyCheckIn ?? 50}" /></div>
          <div><label class="af-label">Streak Bonus / Day (+RP)</label><input id="rr-str" type="number" min="0" class="af-input" value="${r.xpStreakBonus ?? 10}" /></div>
          <div><label class="af-label">Mini Arcade Win (+RP)</label><input id="rr-arc" type="number" min="0" class="af-input" value="${r.xpPerArcadeWin ?? 25}" /></div>
          <div><label class="af-label">Save to My List (+RP)</label><input id="rr-wl" type="number" min="0" class="af-input" value="${r.xpPerWatchlistAdd ?? 10}" /></div>
          <div><label class="af-label">Watch Together (+RP)</label><input id="rr-wt" type="number" min="0" class="af-input" value="${r.xpPerWatchTogether ?? 40}" /></div>
        </div>
        <div style="max-width:240px"><label class="af-label">Episode Completion % Threshold</label><input id="rr-pct" type="number" min="10" max="100" class="af-input" value="${r.completeThresholdPct ?? 50}" /></div>
        <div class="af-wrap">
          <button type="submit" class="af-btn-red">Save RP Rules Live</button>
          <button type="button" class="af-btn-ghost" id="rr-reset-all">Reset All Users to 0 RP</button>
        </div>
      </form>

      <form id="tier-form" class="adm-sec-box af-stack">
        <h3 style="font-size:17px;font-weight:800">Customize All 14 Rank Tier Names &amp; Icons</h3>
        <div class="af-tier-grid">
          ${effTiers.map(t => `
            <div class="af-tier-card">
              <div class="af-small af-dim">Lv.${t.minLevel}${t.maxLevel?"–"+t.maxLevel:"+"} • ${AF.rpForLevel(t.minLevel).toLocaleString()}+ RP</div>
              <div class="af-flex">
                <input class="af-input" style="width:52px;padding:6px;text-align:center" data-ti-ic="${t.minLevel}" value="${AF.esc(t.icon)}" />
                <input class="af-input" style="padding:6px 10px" data-ti-nm="${t.minLevel}" value="${AF.esc(t.name)}" />
              </div>
            </div>`).join("")}
        </div>
        <button type="submit" class="af-btn-red" style="width:fit-content">Save Tier Names &amp; Icons</button>
      </form>

      <div class="adm-sec-box">
        <h3 style="font-size:17px;font-weight:800;margin-bottom:10px">Adjust Member Rank Points (${this.users.length})</h3>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Member</th><th>Tier / Lv</th><th>RP</th><th>Set RP</th></tr></thead>
            <tbody>
              ${this.users.length ? this.users.map(u => {
                const lv = AF.calcLevel(u.xp || 0), t = AF.getTier(lv.level);
                return `<tr>
                  <td><strong>${AF.esc(u.displayName||u.username)}</strong><div class="af-small af-dim font-mono">${AF.esc(u.uid)}</div></td>
                  <td>${t.icon} ${AF.esc(t.name)} • Lv.${lv.level}</td>
                  <td class="font-mono" style="color:#ff6b73;font-weight:800">${Number(u.xp||0).toLocaleString()} RP</td>
                  <td><div class="af-flex"><input type="number" class="af-input" data-rp-in="${AF.esc(u.uid)}" value="${Number(u.xp||0)}" style="width:110px;padding:6px 10px" /><button type="button" class="af-btn-red af-btn-sm" data-rp-set="${AF.esc(u.uid)}">Set</button></div></td>
                </tr>`;
              }).join("") : `<tr><td colspan="4" style="text-align:center;color:#A0A0A0;padding:24px">0 users found.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;

    body.querySelector("#rp-rules-form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await this.saveSettingsPatch({
          xpRules: {
            xpPerComplete: Math.max(0, Number(body.querySelector("#rr-ep").value || 0)),
            xpPerDailyCheckIn: Math.max(0, Number(body.querySelector("#rr-day").value || 0)),
            xpStreakBonus: Math.max(0, Number(body.querySelector("#rr-str").value || 0)),
            xpPerArcadeWin: Math.max(0, Number(body.querySelector("#rr-arc").value || 0)),
            xpPerWatchlistAdd: Math.max(0, Number(body.querySelector("#rr-wl").value || 0)),
            xpPerWatchTogether: Math.max(0, Number(body.querySelector("#rr-wt").value || 0)),
            completeThresholdPct: Math.min(100, Math.max(10, Number(body.querySelector("#rr-pct").value || 50)))
          }
        }, "Rank Point rules saved live!");
      } catch (err) { AF.toast(err.message, "error"); }
    };

    body.querySelector("#tier-form").onsubmit = async (e) => {
      e.preventDefault();
      const customTiers = {};
      AF.TIERS.forEach(t => {
        const ic = body.querySelector(`[data-ti-ic="${t.minLevel}"]`).value.trim() || t.icon;
        const nm = body.querySelector(`[data-ti-nm="${t.minLevel}"]`).value.trim() || t.name;
        customTiers[String(t.minLevel)] = { name: nm, icon: ic };
      });
      try {
        await this.saveSettingsPatch({ customTiers }, "All 14 Rank Tier names & icons saved!");
        this.renderDashboard();
      } catch (err) { AF.toast(err.message, "error"); }
    };

    body.querySelector("#rr-reset-all").onclick = async () => {
      if (!confirm("Reset EVERY user's Rank Points (RP) and streaks to 0?")) return;
      try { await AF.db.adminResetAllRp(); AF.toast("All users reset to 0 RP!", "success"); await this.loadData(); this.renderDashboard(); }
      catch (err) { AF.toast(err.message, "error"); }
    };

    body.querySelectorAll("[data-rp-set]").forEach(btn => {
      btn.onclick = async () => {
        const uid = btn.dataset.rpSet;
        const inp = body.querySelector(`[data-rp-in="${uid}"]`);
        try { await AF.db.adminSetUserRp(uid, Number(inp.value || 0)); AF.toast("Member RP updated!", "success"); await this.loadData(); this.renderDashboard(); }
        catch (err) { AF.toast(err.message, "error"); }
      };
    });
  },

  // ---------------- 8. USERS ----------------
  tabUsers(body) {
    const q = (this.userFilter || "").toLowerCase();
    const list = this.users.filter(u => !q || String(u.displayName||"").toLowerCase().includes(q) || String(u.username||"").toLowerCase().includes(q) || String(u.uid||"").toLowerCase().includes(q));
    body.innerHTML = `
      <div class="adm-sec-box af-stack">
        <div class="af-row">
          <h3 style="font-size:18px;font-weight:800">Registered Users (${list.length})</h3>
          <input id="u-sr" class="af-input" style="max-width:260px" value="${AF.esc(this.userFilter)}" placeholder="Search user or UID..." />
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>User</th><th>Level / RP</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${list.length ? list.map(u => {
                const lv = AF.calcLevel(u.xp || 0);
                return `<tr>
                  <td><strong>${AF.esc(u.displayName||u.username)}</strong><div class="af-small af-dim font-mono">${AF.esc(u.uid)}</div></td>
                  <td class="font-mono">Lv.${lv.level} (${Number(u.xp||0).toLocaleString()} RP)</td>
                  <td><span class="af-chip ${u.banned?"af-chip-red":"af-chip-green"}">${u.banned?"Banned":"Active"}</span></td>
                  <td><button type="button" class="af-btn-ghost af-btn-sm" data-ub="${AF.esc(u.uid)}">${u.banned?"Unban":"Flag/Ban"}</button></td>
                </tr>`;
              }).join("") : `<tr><td colspan="4" style="text-align:center;color:#A0A0A0;padding:24px">0 users found.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;
    body.querySelector("#u-sr").oninput = e => {
      const pos = e.target.selectionStart || 0;
      this.userFilter = e.target.value;
      this.tabUsers(body);
      const nx = body.querySelector("#u-sr");
      if (nx) { nx.focus(); try { nx.setSelectionRange(pos, pos); } catch (err) {} }
    };
    body.querySelectorAll("[data-ub]").forEach(b => b.onclick = async () => {
      const u = this.users.find(x => x.uid === b.dataset.ub); if (!u) return;
      try { await AF.db.adminUpdateUserFlag(u.uid, { banned: !u.banned }); await this.loadData(); this.renderDashboard(); } catch (e) { AF.toast(e.message, "error"); }
    });
  },

  // ---------------- 9. REPORTS ----------------
  tabReports(body) {
    body.innerHTML = `
      <div class="adm-sec-box">
        <h3 style="font-size:18px;font-weight:800;margin-bottom:10px">Playback Reports (${this.reports.length})</h3>
        ${this.reports.length ? this.reports.map(r => `
          <div class="af-row" style="padding:12px 0;border-bottom:1px solid #222">
            <div><strong>${AF.esc(r.title)}</strong> EP ${r.episode} <span class="af-chip ${r.status==="open"?"af-chip-red":"af-chip-green"}">${AF.esc(r.status)}</span><div class="af-small af-muted">${AF.esc(r.issue)} — ${AF.esc(r.note||"")}</div></div>
            <div class="af-flex"><button type="button" class="af-btn-ghost af-btn-sm" data-rt="${AF.esc(r.id)}">${r.status==="open"?"Resolve":"Reopen"}</button><button type="button" class="af-btn-red af-btn-sm" data-rd="${AF.esc(r.id)}">Delete</button></div>
          </div>`).join("") : `<p class="af-small af-muted">No reports submitted.</p>`}
      </div>`;
    body.querySelectorAll("[data-rt]").forEach(b => b.onclick = async () => {
      const r = this.reports.find(x => x.id === b.dataset.rt); if (!r) return;
      await AF.db.adminUpdateReport(r.id, r.status === "open" ? "resolved" : "open"); await this.loadData(); this.renderDashboard();
    });
    body.querySelectorAll("[data-rd]").forEach(b => b.onclick = async () => {
      await AF.db.adminDeleteReport(b.dataset.rd); await this.loadData(); this.renderDashboard();
    });
  },

  // ---------------- 10. SITE, SOCIAL, LEGAL, API & BACKUP ----------------
  tabSettings(body) {
    const s = this.pubSettings;
    const lp = s.legalPages || AF.DEFAULT_CONFIG.legalPages;
    const soc = s.social || {};
    body.innerHTML = `
      <form id="s-form" class="af-stack">
        <div class="adm-sec-box af-stack">
          <h3 style="font-size:18px;font-weight:800">Announcement Bar &amp; Maintenance</h3>
          <div class="af-grid-2">
            <div><label class="af-label">Announcement Text</label><input id="st-ann" class="af-input" value="${AF.esc(s.announcement?.text||"")}" placeholder="New episodes every Friday!" /></div>
            <div><label class="af-label">Announcement Link (optional)</label><input id="st-annl" class="af-input font-mono" value="${AF.esc(s.announcement?.link||"")}" placeholder="#/trending" /></div>
          </div>
          <div><label class="af-label">Maintenance Message</label><input id="st-mmmsg" class="af-input" value="${AF.esc(s.features?.maintenanceMessage||"AYANFLIX will be back shortly.")}" /></div>
          <div class="af-wrap" style="gap:16px">
            <label class="af-flex af-small"><input type="checkbox" id="st-ae" ${s.announcement?.enabled?"checked":""} /> Show Announcement Bar</label>
            <label class="af-flex af-small"><input type="checkbox" id="st-mm" ${s.features?.maintenanceMode?"checked":""} /> Enable Maintenance Mode</label>
          </div>
        </div>

        <div class="adm-sec-box af-stack">
          <h3 style="font-size:18px;font-weight:800">Social Links &amp; Footer Text</h3>
          <div class="af-grid-3">
            <div><label class="af-label">Telegram URL</label><input id="sc-tg" class="af-input font-mono" value="${AF.esc(soc.telegram||"")}" /></div>
            <div><label class="af-label">WhatsApp URL</label><input id="sc-wa" class="af-input font-mono" value="${AF.esc(soc.whatsapp||"")}" /></div>
            <div><label class="af-label">Discord URL</label><input id="sc-dc" class="af-input font-mono" value="${AF.esc(soc.discord||"")}" /></div>
            <div><label class="af-label">Instagram URL</label><input id="sc-ig" class="af-input font-mono" value="${AF.esc(soc.instagram||"")}" /></div>
            <div><label class="af-label">YouTube URL</label><input id="sc-yt" class="af-input font-mono" value="${AF.esc(soc.youtube||"")}" /></div>
            <div><label class="af-label">Support Email</label><input id="sc-em" class="af-input" value="${AF.esc(soc.email||"")}" /></div>
          </div>
          <div><label class="af-label">Footer Notice Line (after Brand Name)</label><input id="st-ft" class="af-input" value="${AF.esc(s.footerText||AF.DEFAULT_CONFIG.footerText)}" /></div>
        </div>

        <div class="adm-sec-box af-stack">
          <h3 style="font-size:18px;font-weight:800">Legal &amp; Info Pages</h3>
          <div><label class="af-label">About Page</label><textarea id="lg-ab" rows="2" class="af-textarea">${AF.esc(lp.about||"")}</textarea></div>
          <div><label class="af-label">Contact Page</label><textarea id="lg-co" rows="2" class="af-textarea">${AF.esc(lp.contact||"")}</textarea></div>
          <div><label class="af-label">Terms of Service</label><textarea id="lg-tm" rows="2" class="af-textarea">${AF.esc(lp.terms||"")}</textarea></div>
          <div><label class="af-label">DMCA Notice</label><textarea id="lg-dm" rows="2" class="af-textarea">${AF.esc(lp.dmca||"")}</textarea></div>
        </div>

        <div class="adm-sec-box af-stack">
          <h3 style="font-size:18px;font-weight:800">API &amp; Website Connection</h3>
          <div class="af-grid-3">
            <div><label class="af-label">API Mode</label><select id="st-m" class="af-select"><option value="cloud" ${s.apiMode==="cloud"?"selected":""}>Cloud Database Direct</option><option value="anilist" ${s.apiMode==="anilist"?"selected":""}>Public Anime Metadata</option><option value="worker" ${s.apiMode==="worker"?"selected":""}>Custom Worker API</option><option value="empty" ${s.apiMode==="empty"?"selected":""}>Empty / Offline</option></select></div>
            <div><label class="af-label">Custom Worker URL</label><input id="st-w" class="af-input font-mono" value="${AF.esc(s.workerBaseUrl||"")}" /></div>
            <div><label class="af-label">Main Website URL</label><input id="st-pu" class="af-input font-mono" value="${AF.esc(s.publicSiteUrl||"")}" placeholder="https://your-site.com" /></div>
          </div>
          <button type="submit" class="af-btn-red" style="width:fit-content">Save All Site Settings Live</button>
        </div>
      </form>

      <div class="adm-sec-box af-stack">
        <h3 style="font-size:18px;font-weight:800">Full Backup &amp; Restore (JSON)</h3>
        <p class="af-small af-muted">Export your entire Brand, Layout, Catalog, Banners, Genres, Languages, and RP Rules in one file.</p>
        <div class="af-wrap">
          <button type="button" class="af-btn-white af-btn-sm" id="bk-exp">⬇ Export Backup JSON</button>
          <label class="adm-upload-btn">⬆ Import Backup JSON<input id="bk-imp" type="file" accept=".json,application/json" hidden /></label>
        </div>
      </div>`;

    body.querySelector("#s-form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await this.saveSettingsPatch({
          apiMode: body.querySelector("#st-m").value,
          workerBaseUrl: body.querySelector("#st-w").value.trim(),
          publicSiteUrl: body.querySelector("#st-pu").value.trim(),
          footerText: body.querySelector("#st-ft").value.trim(),
          announcement: {
            enabled: body.querySelector("#st-ae").checked,
            text: body.querySelector("#st-ann").value.trim(),
            link: body.querySelector("#st-annl").value.trim()
          },
          features: {
            ...(this.pubSettings.features || {}),
            maintenanceMode: body.querySelector("#st-mm").checked,
            maintenanceMessage: body.querySelector("#st-mmmsg").value.trim()
          },
          social: {
            telegram: body.querySelector("#sc-tg").value.trim(),
            whatsapp: body.querySelector("#sc-wa").value.trim(),
            discord: body.querySelector("#sc-dc").value.trim(),
            instagram: body.querySelector("#sc-ig").value.trim(),
            youtube: body.querySelector("#sc-yt").value.trim(),
            email: body.querySelector("#sc-em").value.trim()
          },
          legalPages: {
            about: body.querySelector("#lg-ab").value.trim(),
            contact: body.querySelector("#lg-co").value.trim(),
            terms: body.querySelector("#lg-tm").value.trim(),
            dmca: body.querySelector("#lg-dm").value.trim()
          }
        }, "Site, Social, Legal & API settings saved!");
        this.renderDashboard();
      } catch (err) { AF.toast(err.message, "error"); }
    };

    body.querySelector("#bk-exp").onclick = () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        settings: this.pubSettings,
        genres: this.genres,
        banners: this.banners,
        catalog: this.catalog
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `ayanflix-backup-${AF.todayKey()}.json`;
      a.click();
      AF.toast("Backup JSON downloaded!", "success");
    };

    body.querySelector("#bk-imp").onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (parsed.settings) await AF.db.adminSavePublicSettings(deepMerge(AF.DEFAULT_CONFIG, parsed.settings));
        if (Array.isArray(parsed.genres)) await AF.db.adminSaveGenres(parsed.genres);
        if (Array.isArray(parsed.banners)) for (const b of parsed.banners) await AF.db.adminSaveBanner(b);
        if (Array.isArray(parsed.catalog)) for (const it of parsed.catalog) await AF.db.adminSaveItem(it);
        AF.toast("Backup restored live!", "success");
        await this.loadData(); this.renderDashboard();
      } catch (err) { AF.toast("Import failed: " + err.message, "error"); }
      e.target.value = "";
    };
  }
};

document.addEventListener("DOMContentLoaded", () => AF.admin.boot());
