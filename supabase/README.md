Supabase is linked to this repository. When a new file in `migrations/`
reaches `main`, Supabase runs it on Dabia's database, once, in a single
transaction. Never edit a file that has already run: add a new one.

Files dated July and August 2026 were applied before this folder existed. Most
hold only their number, so this folder alone cannot rebuild the database.
