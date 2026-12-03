# Bella Vista Oasis Spa — Scheduling Fix

## Root cause addressed

The booking engine was using a globally shared capacity check and was rounding the end of treatment + cleaning to the next `:00`/`:30` mark. This could make a room's cleaning period behave like a larger blocking interval and could make one occupied resource affect unrelated rooms.

## Fix

- Cleaning now ends at the actual time: treatment end + cleaning duration.
- `:00`/`:30` is used only for appointment START slots.
- Room conflicts are evaluated per physical room.
- One occupied room no longer blocks every other compatible room.
- Availability accepts guest count and selected room.
- Completed bookings are no longer treated as active scheduling intervals in the shared customer-level availability query.
- Booking creation validates the selected/available room inside the same day lock.
- Room cleaning records use the actual cleaning end time.
- Existing UI/design was preserved.

## Example

For a 1:00–1:45 PM service with 30 minutes cleaning:

- Service: 1:00–1:45
- Cleaning: 1:45–2:15
- 2:00 start: unavailable
- 2:30 start: available

The cleaning period itself is not rounded to 2:30.

## Validation performed

PHP syntax checks passed for all PHP files and `js/booking.js` passed Node syntax validation.

## Round 3 — defects 4, 5, 6

- **4. Live room status** (`rooms.php`, `calculate_room_live_status`): all of a room's bookings are now read (ordered by start time, archived ones skipped) before a status is chosen. Priority: OCCUPIED > CLEANING > RESERVED, so a later booking can no longer hide a room that is in use or being cleaned.
- **5. Admin writes now check rooms** (`schedule.php`, `portal.php`, `rooms.php`):
  - `slot_error()` applies the same room rule to admins: an edited/rescheduled/reopened booking must have its current room free at the new time (or any compatible room if it has none).
  - New helper `ensure_booking_room()` gives every admin-created, reopened, restored or rescheduled booking a room + cleaning record inside the same day lock and transaction. If no room fits, the whole write is refused and rolled back (no more "Without a room").
  - Admin edit only re-checks the slot when date, time, duration, service, guests or status-reopen changed, so renaming a customer is never blocked by a room problem.
  - Admin create accepts an optional `roomCode`; otherwise a room is chosen automatically.
  - Side effect: the reschedule-request check (customer) now uses the booking's real guest count.
- **6. Unavailable-slot reasons** (`schedule.php`, `js/booking.js`): `api_availability` slots now carry `reason`, `label` and `message` when not free (booked, cleaning, maintenance, no_compatible_room, your_booking, too_soon, too_far, outside_hours, closed, limit). Messages never reveal room codes or other customers' times. The time picker shows the label and a tooltip.

Not run: no PHP/MySQL was available when these changes were made, so they were reviewed by reading and bracket-balance checks only. Run `php -l` on `php/*.php` and repeat the availability tests before deploying.

## Round 4 — defects 7 to 10

**Run `database/migrations/2026-12-02-rooms-and-cleaning.sql` once on an existing database** (fresh installs get it from `bellavista.sql`). The app still works before the migration; the new cleaning statuses simply stay unavailable until it is run.

- **7. Solo guests in Family Lounges:** FL-1/FL-2, the FAMILY category and PKG-FL now require 3 to 6 guests (the recommender already described them as 3 to 6). A solo guest or a couple can no longer be offered or assigned a lounge. Business choice: if smaller groups should be allowed, change the `3` in the migration/seed or edit the room in Admin > Rooms.
- **8. Cleaning & Buffer page:**
  - The log shows booking reference, customer, service, service start, treatment end to cleaning end with the cleaning length, status, cleaned-by and completion time.
  - New statuses SKIPPED and CANCELLED. A cancelled/rejected/no-show booking now marks its cleaning CANCELLED instead of "completed".
  - Status changes are validated on the server: COMPLETED/SKIPPED/CANCELLED are final; a cleaning cannot be started or completed before its scheduled start; completing needs a staff name; `completed_at` is set once and no longer rewritten by note edits.
  - The 100-row cut-off is replaced by: all open tasks, plus finished ones from the last 60 days (max 500).
- **9. One cleaning-end formula:** `appt_end_hm()` and `cleaning_end_hm()` in `schedule.php` (built on `occ_end()`) replace the copies in `portal.php` (3 places) and `rooms.php` (3 places). Stale "rounded up" and "30-min" comments/messages were corrected.
- **10. Hard-coded "30 minutes":** the admin pages, booking page hint and account reschedule hint now read the buffer from the server (`bufferMinutes` in the admin data, `buffer` in the availability response). Static marketing pages (index, accommodations, contact) still say 30 minutes in plain text.

Not run: no PHP/MySQL available; reviewed by reading, bracket checks and `node --check` on the JS.

## Round 5 — defects 11 to 13

- **11. Reschedule request check:** a customer's reschedule request is now checked with the booking's real guest count and the room it holds. A time where that room is busy (treatment or cleaning) is refused when the request is made, with a clear message, instead of failing later at admin approval. Customer-facing room errors no longer show room codes or other appointments' times.
- **12. Query load:** `room_day_context($date)` reads rooms, maintenance, room assignments and legacy room rows for the day in 4 queries; `api_availability` passes it through `slot_error()` / `is_room_available()` / `get_available_rooms()`. Before: about 14 slots x 7 rooms x 3-4 queries. After: about 4 queries plus the customer's open-booking count (cached per request). Results are identical; the snapshot is used only by the read-only availability endpoint. Maintenance now blocks when ANY of the day's maintenance windows overlaps (before, only the first row was looked at).
- **13. Maintenance label:** the recommender compared against `MAINTENANCE` but the check returns `room_maintenance`, so rooms under maintenance showed as "Occupied" and could still be offered as a fallback. They now show as Maintenance and are never recommended. The closing-time error message also uses the configured closing time instead of a fixed "9:00 PM".

Not run: no PHP/MySQL available; reviewed by reading and bracket checks.

## Round 6 — verification fixes 1 to 3

- **1. Maintenance rooms no longer shown as free:** `is_room_available()` now refuses any room whose physical status is not AVAILABLE (reason `maintenance`), matching `resolve_booking_room()`, so a listed time can always be booked.
- **2. One maintenance rule:** new `maintenance_window()` (rooms.php) is used by both `is_room_available()` and `calculate_room_live_status()`. A window blocks only between its start time (first day) and end time (last day); days in between are blocked all day. Live status shows MAINTENANCE only while a window is running.
- **3. Dead capacity code removed:** `service_cap()`, `total_cap()`, `peak()` and the `SERVICE_CAPACITY` / `TOTAL_CAPACITY` config keys are gone; config.php now says availability is per room.

Not run: no PHP/MySQL available; reviewed by reading and bracket-balance checks. Run `php -l php/*.php` before deploying.

## Round 7 — verification fixes 4 to 8

- **4. Same-customer overlap:** `day_intervals()` now holds treatment time only; cleaning belongs to the room, so a customer can start a second treatment right after the first.
- **5. Reschedule request and approval use one rule:** both pass the room code `'any'` to `slot_error()`: the booking keeps its room if free at the new time, otherwise any compatible free room is assigned inside the same lock (`move_booking_resources()` then `ensure_booking_room()`). The customer is told when the room changed. Before, a request could be accepted by the time list but refused on submit.
- **6. Cleaning rows:** `move_booking_resources()` only moves or deletes SCHEDULED / IN_PROGRESS cleaning rows; finished ones are history.
- **7. One source for room conflicts:** the `bookings.room_id` check now counts only bookings that have no active assignment row (not-yet-migrated data), so it can no longer disagree with `appointment_room_assignments`.
- **8. Queries and lock:** room, legacy and customer-level queries were run as copies against SQLite (date, status, archived, released, self-exclusion): all as intended. Found and fixed one more: the open-bookings cap counted the booking being rescheduled, so a customer with the maximum could not reschedule. `with_day_lock()` (check, then write inside one transaction, lock released after commit) reads correctly.

Not run: no PHP/MySQL available. Run `php -l php/*.php`, and test GET_LOCK on the real MySQL, before deploying.

## Team photos (About > Meet the Team)

- Five photos saved as `assets/images/team/member-1.jpg` to `member-5.jpg` (480 px squares, cropped on the face for the round frame).
- `js/data.js` ships five starter cards ("Team Member 1" to "5", photo only), so the section shows even before the dashboard has data.
- `admin_seed_defaults()` also seeds them into Admin > Team Profiles (once per site, on the next dashboard open) with the photos already attached. Edit each one there to set the name, role, bio and links; the photo stays unless you change it. The public page sorts cards by name.
- Fix: `content_overlay()` (php/lib.php) now returns the starter team (`starter_team()`) while the team list is empty and was never seeded, so Meet the Team shows on the public site immediately, not only after the dashboard is opened once. Before this, an empty team list from the server hid the section.
