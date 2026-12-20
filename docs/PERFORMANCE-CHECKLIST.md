# REKORA — Real-device performance checklist

**Status:** proposed targets from TECHNICAL-PRD §8 (T11). Confirm numbers after
the first low-cost-device run. The app should load its shell quickly and fail
clearly with no network; offline *entry* is not in v1.

## Targets

| Measure | Target |
|---|---|
| First useful screen, mid-range Android on 3G/4G | under 3 s |
| Confirm a sale, normal 4G | under 1.5 s |
| Taps to record a repeat-customer sale | 5 or fewer |
| Balance shown after saving | immediately, from the server's answer |
| Duplicate save on double tap | one record only |

`Telemetry` (mounted in the root layout) reports `fcp_ms` and `lcp_ms` to the
configured error-reporting endpoint, or to the redacted console when none is
configured.

## Before each pilot phase

1. Use a real low-cost Android phone on mobile data, not a laptop emulator.
2. Clear the browser cache, then open the app and note FCP/LCP from DevTools
   (Performance panel) and any telemetry events.
3. Record a sale with a part payment. Count taps and time from open to the
   success message. Confirm the balance shown matches the total minus paid.
4. Double-tap "Confirm & save sale". Check only one sale exists.
5. Turn mobile data off mid-save. Check the clear "Not saved yet" message and
   that retrying does not create a second sale.
6. Add payments in several steps, reload, and confirm everything is still there.
7. Open the Record-a-sale sheet from the bottom nav and from Home. It must open
   in place (no page navigation), close with the X/backdrop/Escape, and refresh
   the underlying totals after a save.

## Practical rules already followed

- No heavy animation libraries; only small icon assets and an SVG wordmark.
- Each screen loads only the data it needs.
- Loading and failure states are shown immediately.
- The Record-a-sale sheet fetches its own bootstrap data once per open and
  keeps the current screen mounted behind it.

## Results template

```
Device:
Browser / version:
Network:
Date:
FCP:        ms   LCP:        ms
Taps to save repeat sale:
Time to success:        s
Double-tap test:  pass / fail
Offline-mid-save test:  pass / fail
Reload persistence:  pass / fail
Modal open/close/save refresh:  pass / fail
Notes:
```
