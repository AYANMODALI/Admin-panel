// Run locally once: ADMIN_EMAIL=you@gmail.com npm run set-admin
import "dotenv/config";
import admin from "firebase-admin";

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    databaseURL: process.env.FIREBASE_DATABASE_URL
  });
}

const email = process.env.ADMIN_EMAIL;
if (!email) {
  console.error("Set ADMIN_EMAIL in server/.env");
  process.exit(1);
}

const user = await admin.auth().getUserByEmail(email);
await admin.auth().setCustomUserClaims(user.uid, { admin: true });
await admin.database().ref(`admins/${user.uid}`).set(true);
console.log(`Granted admin:true Custom Claim to ${email} (UID: ${user.uid})`);
process.exit(0);
