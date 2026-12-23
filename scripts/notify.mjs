import admin from 'firebase-admin';

const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!serviceAccountRaw) {
  console.error('FIREBASE_SERVICE_ACCOUNT secret is missing.');
  process.exit(1);
}

const serviceAccount = JSON.parse(serviceAccountRaw);
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const db = admin.firestore();
const messaging = admin.messaging();

const TARGET_EXAM_ISO = '2027-03-03T10:00:00+05:30';
const diffMs = Math.max(0, new Date(TARGET_EXAM_ISO).getTime() - Date.now());
const daysLeft = Math.ceil(diffMs / 86400000);

const title = 'Hari Examination Tracker';
const body =
  daysLeft > 0
    ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left until Class 12 Board Exams (3 Mar 2027, 10:00 AM IST). Stay steady!`
    : 'Exam day has arrived. You have got this!';

const tokenSnap = await db.collectionGroup('tokens').get();
const docs = tokenSnap.docs;
console.log(`Found ${docs.length} registered device tokens.`);

for (let i = 0; i < docs.length; i += 500) {
  const slice = docs.slice(i, i + 500);
  const tokens = slice.map((d) => d.id);
  const res = await messaging.sendEachForMulticast({
    tokens,
    notification: { title, body },
  });

  const batch = db.batch();
  let removed = 0;
  res.responses.forEach((r, idx) => {
    const code = r.error?.code;
    if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
      batch.delete(slice[idx].ref);
      removed += 1;
    }
  });
  if (removed > 0) {
    await batch.commit();
    console.log(`Removed ${removed} stale token(s).`);
  }
}
