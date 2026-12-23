# Backend Schema (Firestore)

Book-back questions come from `seed-data.json`. Only user data is stored.

```
usernames/{name}          { uid, email }
users/{uid}               { name, username, email, phone?, className, section,
                            theme, accent, textColor, motion, examDates{subject:iso} }
  copies/{copyId}         { subject, name, chapterIds[], createdAt }   // main = "main-{subject}"
    ticks/{chapterId}     { done: { questionKey: timestamp } }
  extras/{id}             { subject, chapterId, section?, title?, name, createdAt }
  plans/{id}              { date, title, subjects[], start?, end?, description,
                            items[{subject, chapterId, key, done}] }
  sessions/{id}           { date, mode, minutes, startedAt }
  exams/{id}              { name, month:"2026-12", max, marks{tamil,english,maths,physics,chemistry,cs}, total }
  tokens/{token}          { createdAt }
```

`questionKey`: `mcq_1`, `short_4`, or `x_{extraId}`. Copies share questions but keep their own ticks. Analysis and streaks are calculated from tick timestamps and sessions.

## Security rules
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /usernames/{name} {
      allow get: if true;
      allow list: if false;
      allow create: if request.auth != null
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.email == request.auth.token.email;
      allow delete: if request.auth != null && resource.data.uid == request.auth.uid;
    }
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## Account deletion
Firestore does not delete subcollections automatically. The app must delete ticks, copies, extras, plans, sessions, exams, tokens, the user and username documents, local music, then the login.
