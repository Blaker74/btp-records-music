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

The homepage ships with seven approved songs and falls back to them if the catalog cannot be loaded. After the schema is applied, `/admin/` can add, edit, reorder, hide, or remove songs without a code change. A new song still needs a static page under `songs/` when verified lyrics are ready.
