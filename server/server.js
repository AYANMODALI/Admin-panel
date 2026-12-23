import "dotenv/config";
import express from "express";
import http from "http";
import cors from "cors";
import { Server } from "socket.io";
import admin from "firebase-admin";

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    databaseURL: process.env.FIREBASE_DATABASE_URL
  });
}

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || "*" }));
app.use(express.json());

// Server-side Admin Verification Middleware (never trusts client-side role!)
async function requireAdmin(req, res, next) {
  const hdr = req.headers.authorization || "";
  const token = hdr.startsWith("Bearer ") ? hdr.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Missing auth token" });
  try {
    const decoded = await admin.auth().verifyIdToken(token);
    if (decoded.admin !== true) return res.status(403).json({ error: "Admin claim required" });
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid token" });
  }
}

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "AYANFLIX API" }));

app.get("/api/admin/stats", requireAdmin, async (_req, res) => {
  const [cat, users, reps] = await Promise.all([
    admin.database().ref("catalog").once("value"),
    admin.database().ref("users").once("value"),
    admin.database().ref("reports").once("value")
  ]);
  res.json({
    catalogCount: Object.keys(cat.val() || {}).length,
    usersCount: Object.keys(users.val() || {}).length,
    reportsCount: Object.keys(reps.val() || {}).length
  });
});

// Real-time Socket.IO Watch Together rooms
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CORS_ORIGIN || "*" } });
io.on("connection", (socket) => {
  socket.on("room:join", ({ roomId, name }) => {
    if (!roomId) return;
    socket.join(roomId);
    io.to(roomId).emit("room:system", { text: `${name || "Viewer"} joined` });
  });
  socket.on("room:sync", ({ roomId, status, time, episode }) => {
    socket.to(roomId).emit("room:sync", { status, time, episode });
  });
  socket.on("room:chat", ({ roomId, user, text }) => {
    io.to(roomId).emit("room:chat", { user, text, at: Date.now() });
  });
});

const port = Number(process.env.PORT || 4000);
server.listen(port, () => console.log(`AYANFLIX server listening on :${port}`));
