# Bella Vista Oasis Spa

A PHP and MariaDB spa booking and administration application. The frontend is plain HTML, CSS, and JavaScript; no Node build step is required.

## Requirements

- PHP 8.0 or later with PDO MySQL enabled
- MariaDB 10.4 or later
- Apache with `mod_rewrite` enabled (XAMPP includes the required components)

## Run locally with XAMPP

1. Place the project folder under `C:\xampp\htdocs`.
2. Start Apache and MySQL in the XAMPP Control Panel.
3. For a fresh local database, import `database/bellavista.sql` using phpMyAdmin. It creates the `bellavista` database and seeds the initial rooms, services, therapists, and settings. Re-importing does not replace existing customer or booking data.
4. Check the database connection values in `php/config.php` and adjust them for your local MariaDB account.
5. Open `http://localhost/<project-folder>/` in a browser.

The provided database seed includes clearly labelled demo therapist placeholders. Replace them with real staff records before using the system operationally. Never use development database credentials or demo records on a public production site.

## Booking and resource rules

### Payments and overdue bookings

Bookings that remain unpaid at their scheduled start are cancelled, marked overdue, have their assigned resources released, and trigger a customer notification. The overdue sweep runs when booking data is loaded; there is no background scheduler in this project, so the cancellation and notification can be delayed until the next customer or admin request.

### Therapists

- Group bookings require one distinct, active, qualified therapist per guest. The assignment dialog limits selection, and the server validates the exact count and eligibility.
- Therapist specializations are selected from active spa services. Existing specializations for services no longer offered remain visible as legacy choices.
- New employee codes are generated server-side in sequence (`TH-###`) and cannot be changed when editing an existing therapist.

### Rooms

- A room's physical status is `AVAILABLE`, `MAINTENANCE`, or `INACTIVE`. Appointment reservations are shown separately in the live state.
- Rooms with upcoming active bookings appear as `RESERVED` on the room list and are excluded from the dashboard's available-room count. This summary does not prevent booking the same room at a non-overlapping time.
- A completed booking no longer counts as an upcoming reservation. On its appointment date, the live state still reflects treatment occupancy and the cleaning buffer; the room becomes `AVAILABLE` after that interval ends.
- Cancelled, rejected, and no-show bookings release their room and therapist assignments.

## Project map

- `api/index.php` — HTTP API routes
- `php/` — database, booking, payment, scheduling, and resource workflows
- `js/` and `css/` — browser interface and styling
- `database/bellavista.sql` — fresh-install schema and seed data
- `SCHEDULING_FIX_NOTES.md` — detailed scheduling implementation history

## Quick validation

From the project directory:

```powershell
& 'C:\xampp\php\php.exe' -l 'php\rooms.php'
node --check 'js\admin.js'
git diff --check
```
