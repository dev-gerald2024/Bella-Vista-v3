-- Run ONCE on an existing database (fresh installs get this from bellavista.sql).

-- 1. Cleaning log: tasks can now be skipped or cancelled.
ALTER TABLE room_cleaning
  MODIFY `status` enum('SCHEDULED','IN_PROGRESS','COMPLETED','SKIPPED','CANCELLED') NOT NULL DEFAULT 'SCHEDULED';

-- Cleanings that were auto-closed as "[Cancelled]" when their booking was cancelled are CANCELLED, not completed.
UPDATE room_cleaning SET status = 'CANCELLED', completed_at = NULL
 WHERE status = 'COMPLETED' AND notes LIKE '%[Cancelled]';

-- 2. Family lounges are for groups of 3 to 6: a solo guest or a couple can no longer be given one.
--    (Change the 3 to 1 or 2 if the spa wants to allow smaller groups there.)
UPDATE rooms           SET min_guests = 3 WHERE category_code = 'FAMILY' AND min_guests < 3;
UPDATE room_categories SET min_guests = 3 WHERE code          = 'FAMILY' AND min_guests < 3;
UPDATE packages        SET min_guests = 3 WHERE category_code = 'FAMILY' AND min_guests < 3;
