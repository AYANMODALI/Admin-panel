/*
 * Isolated Cloud Database & Authentication Connector for AYANFLIX.
 * NOTE: Public web config identifies your project to browsers.
 * Real security MUST be enforced via firebase/database.rules.json
 * and server-verified Custom Claims (server/set-admin.js + server/server.js).
 */
window.AF = window.AF || {};

(function() {
  const CLOUD_CONFIG = {
    apiKey: "AIzaSyA053WOnafwsRKyuW6nHR3lLV1Zy1IpWKA",
    authDomain: "vip-ayan.firebaseapp.com",
    databaseURL: "https://vip-ayan-default-rtdb.firebaseio.com",
    projectId: "vip-ayan",
    storageBucket: "vip-ayan.firebasestorage.app",
    messagingSenderId: "1053682795929",
    appId: "1:1053682795929:web:4cfb02b6e38b922b453f08",
    measurementId: "G-2CFGB663MX"
  };

  const SDK_URLS = [
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js",
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js",
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js"
  ];

  let app = null, auth = null, db = null, ready = false, initPromise = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[data-sdk="${src}"]`)) { resolve(); return; }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.setAttribute("data-sdk", src);
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("SDK load failed"));
      document.head.appendChild(s);
    });
  }

  AF.db = {
    getConfig() { return { ...CLOUD_CONFIG }; },
    isReady() { return ready; },
    getAuth() { return auth; },
    getRtdb() { return db; },

    async init() {
      if (initPromise) return initPromise;
      initPromise = (async () => {
        try {
          if (typeof window.firebase === "undefined") {
            for (const url of SDK_URLS) { await loadScript(url); }
          }
          if (typeof window.firebase === "undefined" || !window.firebase.initializeApp) {
            ready = false;
            return false;
          }
          app = window.firebase.apps.length ? window.firebase.app() : window.firebase.initializeApp(CLOUD_CONFIG);
          auth = window.firebase.auth ? window.firebase.auth() : null;
          db = window.firebase.database ? window.firebase.database() : null;
          ready = !!(app && (auth || db));
          return ready;
        } catch (err) {
          ready = false;
          return false;
        }
      })();
      return initPromise;
    },

    async checkIsAdmin(user) {
      if (!user) return false;
      try {
        // Server-verified Custom Claim check (issued by server/set-admin.js)
        const tokenRes = await user.getIdTokenResult(true);
        if (tokenRes && tokenRes.claims && tokenRes.claims.admin === true) return true;
      } catch (e) {}
      if (db) {
        try {
          // Optional owner-UID whitelist node check (locked down by DB rules)
          const snap = await db.ref("admins/" + user.uid).once("value");
          if (snap.val() === true) return true;
        } catch (e) {}
      }
      return false;
    },

    // Public read-only catalog (only published items returned)
    async fetchCatalog(includeDrafts) {
      if (!db) return [];
      try {
        const snap = await db.ref("catalog").once("value");
        const val = snap.val();
        if (!val) return [];
        const list = Array.isArray(val)
          ? val.filter(Boolean)
          : Object.keys(val).map(k => ({ id: k, ...val[k] }));
        return includeDrafts ? list : list.filter(item => item && item.published !== false);
      } catch (e) {
        return [];
      }
    },

    async fetchBanners() {
      if (!db) return [];
      try {
        const snap = await db.ref("banners").once("value");
        const val = snap.val();
        if (!val) return [];
        return Array.isArray(val) ? val.filter(Boolean) : Object.keys(val).map(k => ({ id: k, ...val[k] }));
      } catch (e) { return []; }
    },

    async fetchGenres() {
      if (!db) return null;
      try {
        const snap = await db.ref("genres").once("value");
        const val = snap.val();
        if (Array.isArray(val)) return val;
        if (val && typeof val === "object") return Object.values(val);
        return null;
      } catch (e) { return null; }
    },

    async fetchPublicSettings() {
      if (!db) return null;
      try {
        const snap = await db.ref("settings/public").once("value");
        return snap.val() || null;
      } catch (e) { return null; }
    },

    // User private profile & lists (protected by rules: auth.uid === $uid)
    async fetchUserProfile(uid) {
      if (!db || !uid) return null;
      try {
        const snap = await db.ref("users/" + uid).once("value");
        return snap.val() || null;
      } catch (e) { return null; }
    },

    async saveUserProfile(uid, data) {
      if (!db || !uid) return false;
      try {
        const safe = {
          uid,
          displayName: data.displayName || "Member",
          username: data.username || "member",
          photoURL: data.photoURL || "",
          bio: data.bio || "",
          frame: data.frame || "none",
          xp: Number(data.xp || 0),
          episodesWatched: Number(data.episodesWatched || 0),
          streakDays: Number(data.streakDays || 0),
          lastCheckIn: data.lastCheckIn || "",
          updatedAt: Date.now()
        };
        await db.ref("users/" + uid).update(safe);
        // Public leaderboard projection (never leaks email!)
        await db.ref("leaderboard/" + uid).set({
          displayName: safe.displayName,
          username: safe.username,
          photoURL: safe.photoURL,
          frame: safe.frame,
          xp: safe.xp,
          episodes: safe.episodesWatched,
          streak: safe.streakDays
        });
        return true;
      } catch (e) { return false; }
    },

    async fetchLeaderboard() {
      if (!db) return [];
      try {
        const snap = await db.ref("leaderboard").orderByChild("xp").limitToLast(50).once("value");
        const val = snap.val();
        if (!val) return [];
        return Object.keys(val).map(k => ({ uid: k, ...val[k] })).sort((a, b) => (b.xp || 0) - (a.xp || 0));
      } catch (e) { return []; }
    },

    async syncWatchlist(uid, list) {
      if (!db || !uid) return;
      try { await db.ref("watchlists/" + uid).set(Array.isArray(list) ? list : []); } catch (e) {}
    },
    async fetchWatchlist(uid) {
      if (!db || !uid) return null;
      try { const s = await db.ref("watchlists/" + uid).once("value"); return s.val() || []; } catch (e) { return null; }
    },

    async syncHistory(uid, list) {
      if (!db || !uid) return;
      try { await db.ref("history/" + uid).set(Array.isArray(list) ? list : []); } catch (e) {}
    },
    async fetchHistory(uid) {
      if (!db || !uid) return null;
      try { const s = await db.ref("history/" + uid).once("value"); return s.val() || []; } catch (e) { return null; }
    },

    async submitReport(rep) {
      if (!db) return false;
      try {
        await db.ref("reports").push({ ...rep, status: "open", createdAt: Date.now() });
        return true;
      } catch (e) { return false; }
    },

    // Watch Together Real-time Sync via Cloud RTDB
    async createWatchRoom(roomId, payload) {
      if (!db) throw new Error("Cloud sync unavailable right now.");
      const ref = db.ref("watchRooms/" + roomId);
      const existing = await ref.once("value");
      if (existing.val()) throw new Error("Room ID already exists. Try another ID.");
      await ref.set(payload);
      return payload;
    },
    async getWatchRoom(roomId) {
      if (!db) return null;
      const snap = await db.ref("watchRooms/" + roomId).once("value");
      return snap.val() || null;
    },
    watchRoomRef(roomId) {
      return db ? db.ref("watchRooms/" + roomId) : null;
    },
    async updateWatchRoomPlayback(roomId, playback) {
      if (!db) return;
      await db.ref("watchRooms/" + roomId + "/playback").update({ ...playback, updatedAt: Date.now() });
    },
    async joinRoomMember(roomId, member) {
      if (!db) return;
      const ref = db.ref("watchRooms/" + roomId + "/members/" + member.id);
      await ref.set(member);
      try { ref.onDisconnect().remove(); } catch (e) {}
    },
    async leaveRoomMember(roomId, memberId) {
      if (!db) return;
      try { await db.ref("watchRooms/" + roomId + "/members/" + memberId).remove(); } catch (e) {}
    },
    async sendRoomMessage(roomId, msg) {
      if (!db) return;
      await db.ref("watchRooms/" + roomId + "/chat").push(msg);
    },
    async closeWatchRoom(roomId) {
      if (!db) return;
      await db.ref("watchRooms/" + roomId).remove();
    },

    // ---------------- Admin CRUD (enforced by server rules!) ----------------
    async adminSaveItem(item) {
      if (!db) throw new Error("Database not connected");
      await db.ref("catalog/" + item.id).set(item);
    },
    async adminDeleteItem(id) {
      if (!db) throw new Error("Database not connected");
      await db.ref("catalog/" + id).remove();
    },
    async adminSaveBanner(banner) {
      if (!db) throw new Error("Database not connected");
      await db.ref("banners/" + banner.id).set(banner);
    },
    async adminDeleteBanner(id) {
      if (!db) throw new Error("Database not connected");
      await db.ref("banners/" + id).remove();
    },
    async adminSaveGenres(genres) {
      if (!db) throw new Error("Database not connected");
      await db.ref("genres").set(genres);
    },
    async adminSavePublicSettings(settings) {
      if (!db) throw new Error("Database not connected");
      await db.ref("settings/public").set(settings);
    },
    async adminFetchUsers() {
      if (!db) return [];
      const snap = await db.ref("users").once("value");
      const val = snap.val();
      if (!val) return [];
      return Object.keys(val).map(k => ({ uid: k, ...val[k] }));
    },
    async adminUpdateUserFlag(uid, patch) {
      if (!db) throw new Error("Database not connected");
      await db.ref("users/" + uid).update(patch);
    },
    async adminFetchReports() {
      if (!db) return [];
      const snap = await db.ref("reports").once("value");
      const val = snap.val();
      if (!val) return [];
      return Object.keys(val).map(k => ({ id: k, ...val[k] })).sort((a,b) => (b.createdAt||0) - (a.createdAt||0));
    },
    async adminUpdateReport(id, status) {
      if (!db) throw new Error("Database not connected");
      await db.ref("reports/" + id).update({ status });
    },

    async adminSetUserRp(uid, newRp) {
      if (!db) throw new Error("Database not connected");
      const val = Math.max(0, Math.floor(Number(newRp) || 0));
      const snap = await db.ref("users/" + uid).once("value");
      const u = snap.val() || {};
      await db.ref("users/" + uid).update({ xp: val, updatedAt: Date.now() });
      await db.ref("leaderboard/" + uid).set({
        displayName: u.displayName || u.username || "Member",
        username: u.username || "member",
        photoURL: u.photoURL || "",
        frame: u.frame || "none",
        xp: val,
        episodes: Number(u.episodesWatched || 0),
        streak: Number(u.streakDays || 0)
      });
    },
    async adminResetAllRp() {
      if (!db) throw new Error("Database not connected");
      const snap = await db.ref("users").once("value");
      const val = snap.val() || {};
      const updates = {};
      Object.keys(val).forEach(uid => {
        updates["users/" + uid + "/xp"] = 0;
        updates["users/" + uid + "/streakDays"] = 0;
        updates["leaderboard/" + uid + "/xp"] = 0;
        updates["leaderboard/" + uid + "/streak"] = 0;
      });
      if (Object.keys(updates).length) await db.ref().update(updates);
    },
    async adminDeleteReport(id) {
      if (!db) throw new Error("Database not connected");
      await db.ref("reports/" + id).remove();
    }
  };
})();
