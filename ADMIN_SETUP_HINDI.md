# AYANFLIX — All-In-One Standalone Admin Panel v2

अब वेबसाइट के **लगभग हर फीचर, थंबनेल और ब्रांडिंग** का कंट्रोल इस अलग Admin Panel में है:
1. **Analytics:** यूज़र, कंटेंट, टोटल RP, रिपोर्ट्स + क्विक शॉर्टकट्स।
2. **Brand & Theme:** ब्रांड नाम, टैगलाइन, स्प्लैश टेक्स्ट, **Main Logo / Compact Logo / Favicon / Default Hero Backdrop** (URL या सीधे फोन/PC से **Upload** + Auto Compress!), 4 कलर पिकर्स (`Accent`, `Crimson`, `Background`, `Surface`), Festive Theme (`Off / Auto / Christmas / New Year / Diwali / Holi / Eid / Halloween`), और फीचर ON/OFF टॉगल्स।
3. **Home & Layout:** Empty Hero टेक्स्ट/बटन, **3 Category Tiles**, **14 Homepage Sections** ON/OFF टॉगल्स, और **5-Slot Mobile Bottom Dock Customizer** (`Anime | Hot | [Home] | Ranks | Movies`).
4. **Content & Episodes:** Anime, Movies, Series का पूरा CRUD — **Poster & Backdrop Thumbnail Upload/URL**, Badge, Cast, Trailer, और **Multi-Season & Multi-Episode Editor** (हर एपिसोड के लिए अलग थंबनेल अपलोड, वीडियो लिंक, 480p/720p/1080p, Subtitle `.vtt`)।
5. **Hero Banners:** Edit/Add/Delete रोटेटिंग हीरो बैनर (Upload + Preview)।
6. **Genres & Languages:** Genres और Languages कार्ड्स (नाम, नेटिव स्क्रिप्ट, कोड, रंग) लाइव एडिट करें।
7. **Rank Points & Tiers:** सभी 7 RP नियम, **14 Rank Tiers के नाम व आइकन** बदलें, किसी भी यूज़र का RP सेट करें या सभी को `0 RP` पर रीसेट करें।
8. **Users:** सर्च, Ban/Unban।
9. **Reports:** प्लेबैक रिपोर्ट्स Resolve/Reopen/Delete।
10. **Site, Legal, API & Backup:** Announcement Bar (लिंक सहित), 6 Social Links, Footer टेक्स्ट, About/Contact/Terms/DMCA, Maintenance Mode + मैसेज, API मोड/Worker URL, और **1-Click Export/Import JSON Backup**।

## चलाने का तरीक़ा
`python -m http.server 5174` → `http://localhost:5174/admin.html`
*(Firebase Console → Realtime Database → Rules में `firebase/database.rules.json` Publish करना अनिवार्य है।)*
