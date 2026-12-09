# Test checklist: name screen, Afterword limit, bell dot, post dates

Automated checks already pass (web: 137 tests, mobile: 116 tests, lint and typecheck in both).
This list is what needs a person.

## Before you start

- Web: `cd book-app && npm run dev:demo`, open **http://localhost:3000** (not 3001).
  If it starts on 3001, stop the other dev server first (`lsof -i :3000`).
- Supabase → URL Configuration must list `http://localhost:3000` and `http://localhost:3000/**`.
- Phone: set `EXPO_PUBLIC_API_URL` in `book-mobile-app/.env` to your Mac's local address
  (e.g. `http://192.168.x.x:3000`), then `npm start -- --clear`. Phone and Mac on the same Wi-Fi.
  Use email sign-in on the phone (Google sign-in on Android needs the new build).

## Web (localhost:3000)

### Name screen
- [ ] 1. Sign in with a new Google account → name screen shows, Google name filled in → **Continue** → lands in the app.
- [ ] 2. Sign in with a new email account → name filled in with the part before "@" (e.g. `jane.doe`) → **Skip for now** → lands in the app.
- [ ] 3. Sign out and back in with both accounts → name screen does **not** show again.
- [ ] 4. On the name screen, try `J`, `a@b` and a name over 40 characters → red message, Continue disabled.

### Profile
- [ ] 5. Change your name → saves and shows the new name.
- [ ] 6. Empty name, `J` and `a@b` → error under the field.

### Afterword
- [ ] 7. Make a post → shows your chosen name, not your email.
- [ ] 8. Open a post → shows text like "2h ago · Dec 9, 2026, 3:04 PM".
- [ ] 9. (Optional) 21 posts/comments quickly → the 21st shows "Try again in N minutes."

### Bell
- [ ] 10. Turn on an announcement in Admin → bell dot appears.
- [ ] 11. Open Notifications → dot goes away, stays gone after reload.
- [ ] 12. Change the announcement text → dot comes back.

## Phone (Android dev build)

- [ ] 13. New email account → name screen shows → **Continue** → Library.
- [ ] 14. Close the app fully and reopen → name screen does **not** show again.
- [ ] 15. New account, Wi-Fi off, press **Skip** → error plus "Go to Booklod without saving" link that lets you in.
- [ ] 16. Profile name: same as web steps 5 and 6.
- [ ] 17. Open a post → full date and time show.
- [ ] 18. Bell: same as web steps 10 to 12.

## Before pushing to main

- [ ] 19. Set `EXPO_PUBLIC_API_URL` back to what it was.
- [ ] 20. Vercel env must have `SUPABASE_SERVICE_ROLE_KEY` (without `_DEV`), or saving and Afterword fail.
- [ ] 21. Supabase URL Configuration: remove `https://vercel.app**` (unsafe wildcard).
