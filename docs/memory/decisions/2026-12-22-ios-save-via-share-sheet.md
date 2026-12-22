---
tags: [decision, pwa, cross-platform]
created: 2026-12-22
---

# Saving a clip or snapshot on iOS goes through the share sheet

> On iPhone and iPad, "Save clip" / "Save snapshot" call
> `navigator.share({ files })`. Every other platform keeps the blob download.

## Context

[[decisions/2026-04-17-cross-platform-pwa-first]] rejected branching on iOS for
downloads because fetch + Blob + `<a download>` was believed to work the same
everywhere. It doesn't: in the installed iPhone app, iOS opens the blob in a
full-screen file preview ("Open in …") instead of saving it. A web app has no
API to write to Photos silently; the share sheet is the nearest thing.

## Decision

- `useSaveMedia.ts` fetches the file, then shares it on iPhone/iPad (installed
  app and Safari tab) when `navigator.canShare({ files })` allows it. iPadOS
  reports a Mac user agent, so it is told apart by `maxTouchPoints`.
- iOS only accepts `share()` shortly after a tap. If the fetch outlives that
  window, `share()` rejects with `NotAllowedError`; the file is kept and the
  button becomes "Ready: tap to save", so a second tap shares it at once.
- Closing the sheet (`AbortError`) is a cancel, not an error.
- A non-2xx or empty response saves nothing and shows an inline error.
- The filename is built on the client (`mediaFilename.ts`) from camera, label
  and device-local time, because the server doesn't know the user's time zone.
- `DownloadActions` is keyed by event id, so a file held for the second tap can
  never be saved from another event's page.

## Alternatives

- **Prefetch the clip on page load**, so one tap is nearly always enough:
  rejected, it spends mobile data on every event viewed.
- **Always two taps** (prepare, then save): rejected, most clips are small
  enough for one.
- **Share sheet on every platform**: rejected, a real download is the better
  result on Android and desktop.

## Why it matters

The share sheet can't be tested in CI or an emulator. After changing this code,
check on a real iPhone, in the installed app, that both a clip and a snapshot
can be saved to Photos.
