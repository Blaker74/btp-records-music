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

The homepage ships with two approved songs: Heckemeyer Hoodlums as its main attraction, followed by Breaker Breaker One Nine as Featured #2. The public catalog is the static list of cards in the homepage's #song-grid. Older songs retained in the Supabase database are not displayed. /admin/ remains available for the visitor dashboard and Memory Book moderation.

### Adding a song

1. Copy songs/heckemeyer-hoodlums/index.html to songs/<slug>/index.html and replace its content, metadata, JSON-LD and body data attribute.
2. Add the song's cover and other media under assets/.
3. In index.html, fill in the commented second-featured template immediately after the Heckemeyer Hoodlums main attraction, and add a card to #song-grid at the commented card slot.
4. Add the song to the homepage JSON-LD ItemList and update its numberOfItems. Also add it to the storytelling guide's song list and JSON-LD, and to sitemap.xml. The Heckemeyer Hoodlums page has a comment where a "More from the Bootheel" list can be restored.
5. If the song has a confirmed Apple Music link, add it to assets/data/catalog.json.

## Catalog synchronization

The static homepage, individual song pages, JSON catalog and sitemap must stay in sync. assets/data/catalog.json lists songs with a confirmed Apple Music link; Heckemeyer Hoodlums and Breaker Breaker One Nine are displayed separately. Periodically verify store links through ONCE. Do not publish unverified lyrics.

## Bootheel Memory Book

The public guestbook is at `/memory-book/`. Apply `supabase/bootheel_memory_book.sql` once using a migration. Visitors can submit their own memories (no login); all entries start pending. Row-level security exposes only approved entries, and only confirmed BTP Records allowlisted owner accounts can update status. Open the existing `/admin/` dashboard and use the Memory Book review panel to approve, reject, or unpublish entries; no new account is required. The Supabase table editor also supports moderation. Basic length constraints, link/email filters and a global submission ceiling protect against common spam, but are not a complete bot-defense solution. No email address or precise location is requested. Do not approve entries containing private details, accusations or unauthorized third-party information. Contributors retain their stories; the form grants permission for public display only, not reuse in music or other media.

## Search discovery

The sitemap lists 6 public canonical pages. Keep their lastmod dates accurate on substantive edits; do not list admin or private content. IndexNow ownership file: `/9ecf74d5340c14e5077429181923ff12.txt`. After publishing changed public URLs, submit them to https://api.indexnow.org/indexnow using the host, key and changed URL list. A successful submission does not guarantee indexing. Do not publish static copies of contributor memories: their approved-only live feed preserves the ability to unpublish them. Use Google Search Console URL Inspection and Bing Webmaster Tools to confirm coverage.


### Phase two: December 20, 2026
Responsive WebP hometown imagery and original-image fallbacks; Apple CDN responsive cover sizes. Memory Book topic filters are keyword-based, nonexclusive, and search approved records only; submissions and moderation are unchanged. Public visit tracking now covers homepage, song landing pages, Memory Book and storytelling guide, with existing server deduplication. Browser visibility and trusted Apple clicks reduce automated engagement; metrics are estimates, not independently verified human identities.
