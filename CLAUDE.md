# Family Training Board

A private weekly training board for six family members. `PLAN.md` is the full build plan; read the relevant phase and sections before starting work.

## Rules for every session

- Build one phase at a time. Stop at the end of each phase and list what to check on a phone.
- Design every screen at 390 px wide first. Add the desktop layout after the phone layout works.
- Never log, store, or return a Tonal password. Never log a token, a sign-in code, or an auth request body.
- Only send `GET` requests to `api.tonal.com`, and only to the paths listed in section 7. Do not add Tonal create, edit, or delete calls.
- If Tonal returns 403 or 429, stop syncing until the next night. Do not work around a block.
- Never put real family data in tests, screenshots, or seed files. Use invented names.
- Check who is signed in on the server for every read and write. Hiding a button is not a permission check.
- Keep scoring in one pure module with tests. Screens display scores and never calculate them.
- Change the database only through migrations that are committed to the repo.
