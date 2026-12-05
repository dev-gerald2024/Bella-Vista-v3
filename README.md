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

## Cloudflare Turnstile

Login and account creation display Turnstile when configured. The browser receives only the public site key; PHP verifies each one-use response token with Cloudflare and checks its action. In production, the configured hostname is also checked, and missing keys or verification-service failures block authentication. With no keys set, Turnstile stays disabled for local development.

1. Create a Turnstile widget in Cloudflare and allow the exact hostnames where the site runs.
2. Add the keys to the ignored local configuration file `php/config.local.php`:

   ```php
   <?php
   return [
       'TURNSTILE_SITE_KEY' => 'your-public-site-key',
       'TURNSTILE_SECRET_KEY' => 'your-private-secret-key',
       'TURNSTILE_HOSTNAME' => 'your-site.example',
   ];
   ```

For local development, use Cloudflare's [documented test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) and add `'TURNSTILE_TEST_MODE' => true` to `config.local.php`. Dummy verification responses do not include an action and report a placeholder hostname, so test mode skips those production checks. Test mode is ignored when `PRODUCTION` is enabled. Do not commit real secret keys. With `PRODUCTION` enabled, Turnstile configuration and an exact hostname are mandatory.

## Gmail SMTP and account verification

Registration accepts Gmail addresses only. When SMTP is configured, it sends a one-time verification link and requires verification before login or reservations. Without SMTP, registration works without email verification. SMTP credentials belong in the ignored `php/config.local.php`, never in tracked `php/config.php`.

1. In the Google Account used to send spa email, enable 2-Step Verification and create an [App Password](https://myaccount.google.com/apppasswords). Use the generated App Password, not your normal Google password.
2. Create the ignored local file `php/config.local.php` with these entries. If it already contains Turnstile settings, add the SMTP entries to the same returned array rather than replacing them:

   ```php
   <?php
   return [
       'SMTP_URL' => 'smtp://yourname%40gmail.com:your-16-character-app-password@smtp.gmail.com:587',
       'MAIL_FROM' => 'Bella Vista Oasis Spa <yourname@gmail.com>',
   ];
   ```

   Replace the placeholders with the sender Gmail address and App Password; remove spaces from the App Password and URL-encode special characters. Gmail sends over authenticated TLS on port 587.
3. Restart Apache and create an account with an address you can access. Open the link delivered to that Gmail inbox to verify the account; the user can log in only after verification.

Without SMTP, users can register and log in without email verification, and no verification email is sent. The separate local password-reset flow may use `data/mail.log`. Configure working SMTP to require verification emails. If delivery fails, fixing SMTP and attempting to log in again requests a fresh link.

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
& 'C:\xampp\php\php.exe' -l 'php\lib.php'
& 'C:\xampp\php\php.exe' -l 'api\index.php'
node --check 'js\auth.js'
git diff --check
```
