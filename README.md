# BTP Records — Blake Pierce, Missouri Storyteller

Independent country site for [music.blakethomaspierce.com](https://music.blakethomaspierce.com). Static HTML, CSS, and JavaScript for GitHub Pages. No build step.

## Publish

1. In this repository, open Settings → Pages. Set the source to the `main` branch and the `/` (root) folder.
2. The `CNAME` file already contains `music.blakethomaspierce.com`.
3. In Squarespace DNS, add a CNAME record: host `music`, data `blaker74.github.io`. Leave the apex records for blakethomaspierce.com alone.
4. After GitHub issues a certificate, enforce HTTPS in the Pages settings.

## Visitor counter and catalog

Run `supabase/btp_records_schema.sql` in the Supabase SQL editor for project `bncqcdlzmawlmfworalq`. The script creates the isolated `btp_records` schema and new `btp_records_*` functions. It does not alter existing public tables.

Until that script has been run, the homepage shows `—` and “Syncing live counter.” It does not invent a visitor total.

Then allow the owner account:

```sql
insert into btp_records.admin_allowlist (email)
values ('you@example.com')
on conflict (email) do nothing;
```

Signups are enabled on the project, so a successful login is not enough. The email has to be on that allowlist. The private dashboard is `/admin/` and is marked `noindex`.

## Songs

The homepage ships with eleven approved songs (including the official video for a pending release) and falls back to them if the catalog cannot be loaded. After the schema is applied, `/admin/` can add, edit, reorder, hide, or remove songs without a code change. A new song still needs a static page under `songs/` when verified lyrics are ready.

## Catalog synchronization

The static homepage, individual song pages, JSON catalog and sitemap must stay in sync. `assets/data/catalog.json` lists songs with a confirmed Apple Music link; the pending Heckemeyer Hoodlums video is displayed separately. When enabling the database catalog, use the seed at the end of the schema to add missing released songs without overwriting admin edits. Periodically verify store links through ONCE. Do not publish unverified lyrics.
