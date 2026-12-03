BELLA VISTA OASIS SPA — REALISTIC DEMO DATA

WHAT IT ADDS
- 5 fictional customer accounts
- 20 bookings per customer (100 bookings total)
- Randomized/mixed booking statuses (not a block of consecutive CONFIRMED records)
- 26 customer reviews on completed bookings
- 84 demo payment transactions with mixed payment methods and outcomes
- 16 reschedule requests, including pending, approved, declined and withdrawn examples
- Room and therapist assignments, cleaning schedules, notifications, customer activity
- Sample room maintenance, therapist leave history, favorites and an admin audit entry

IMPORT ORDER
1. Import bellavista-tables-only.sql (or your matching database schema).
2. Import the normal seed.sql to create room categories, rooms, packages, therapists and payment settings.
3. Import demo-realistic-data.sql.

DEMO LOGINS
All five fictional accounts use the same password: BellaDemo2026!
- bella.demo.mikaela@gmail.com
- bella.demo.joshua@gmail.com
- bella.demo.andrea@gmail.com
- bella.demo.gabriel@gmail.com
- bella.demo.sofia@gmail.com

IMPORTANT
These are fictional TEST records, not real customer data. Do not use the sample accounts on a public production site.
The SQL uses marker-based inserts so re-importing it will not duplicate its demo bookings and related records.
To remove the sample dataset, import cleanup-demo-data.sql.
