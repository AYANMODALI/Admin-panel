window.AF = window.AF || {};

AF.auth = {
  async bindListener(cb) {
    if (!AF.db || !AF.db.isReady() || !AF.db.getAuth()) return;
    const auth = AF.db.getAuth();
    auth.onAuthStateChanged(async (u) => {
      if (!u) {
        const cur = AF.store.getUser();
        if (cur && cur.uid) AF.store.clearUser();
        cb(null);
        return;
      }
      const profile = (await AF.db.fetchUserProfile(u.uid)) || {};
      const merged = {
        uid: u.uid,
        email: u.email || "",
        emailVerified: !!u.emailVerified,
        displayName: profile.displayName || u.displayName || (u.email ? u.email.split("@")[0] : "Member"),
        username: profile.username || (u.email ? u.email.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "") : u.uid.slice(0, 8)),
        photoURL: profile.photoURL || u.photoURL || "",
        bio: profile.bio || "",
        frame: profile.frame || "none",
        xp: Number(profile.xp || 0),
        episodesWatched: Number(profile.episodesWatched || 0),
        streakDays: Number(profile.streakDays || 0),
        joinedAt: profile.joinedAt || new Date().toISOString(),
        isLoggedIn: true
      };
      AF.store.saveUser(merged);
      const [wl, hs] = await Promise.all([AF.db.fetchWatchlist(u.uid), AF.db.fetchHistory(u.uid)]);
      if (Array.isArray(wl)) AF.store.setWatchlist(wl);
      if (Array.isArray(hs)) AF.store.setHistory(hs);
      cb(merged);
    });
  },

  async signInEmail(email, password) {
    if (!AF.db.isReady() || !AF.db.getAuth()) throw new Error("Account service is currently offline. Open via http/https with internet.");
    const cred = await AF.db.getAuth().signInWithEmailAndPassword(email, password);
    return cred.user;
  },

  async signUpEmail(email, password, displayName, username) {
    if (!AF.db.isReady() || !AF.db.getAuth()) throw new Error("Account service is currently offline. Open via http/https with internet.");
    const cred = await AF.db.getAuth().createUserWithEmailAndPassword(email, password);
    const u = cred.user;
    const cleanName = String(displayName || "").trim() || email.split("@")[0];
    const cleanUser = String(username || "").trim().replace(/[^a-zA-Z0-9_]/g, "") || "member";
    try { await u.updateProfile({ displayName: cleanName }); } catch (e) {}
    try { await u.sendEmailVerification(); } catch (e) {}
    await AF.db.saveUserProfile(u.uid, {
      displayName: cleanName, username: cleanUser, photoURL: "", bio: "",
      frame: "none", xp: 0, episodesWatched: 0, streakDays: 0
    });
    return u;
  },

  async signInGoogle() {
    if (!AF.db.isReady() || !AF.db.getAuth()) throw new Error("Account service is currently offline. Enable Google provider in your backend console.");
    const provider = new window.firebase.auth.GoogleAuthProvider();
    const cred = await AF.db.getAuth().signInWithPopup(provider);
    return cred.user;
  },

  async sendReset(email) {
    if (!AF.db.isReady() || !AF.db.getAuth()) throw new Error("Account service is currently offline.");
    await AF.db.getAuth().sendPasswordResetEmail(email);
  },

  async resendVerification() {
    if (!AF.db.isReady() || !AF.db.getAuth() || !AF.db.getAuth().currentUser) throw new Error("Please sign in first.");
    await AF.db.getAuth().currentUser.sendEmailVerification();
  },

  async signOut() {
    if (AF.db.isReady() && AF.db.getAuth()) {
      try { await AF.db.getAuth().signOut(); } catch (e) {}
    }
    AF.store.clearUser();
  }
};
