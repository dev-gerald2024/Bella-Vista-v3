-- Remove only Bella Vista demo records created by demo-realistic-data.sql.
USE `bellavista`;
SET FOREIGN_KEY_CHECKS=0;
DELETE rv FROM reviews rv JOIN bookings b ON b.id=rv.booking_id WHERE b.message LIKE 'DEMO-REALISTIC-BK-%';
DELETE rr FROM reschedule_requests rr JOIN bookings b ON b.id=rr.booking_id WHERE b.message LIKE 'DEMO-REALISTIC-BK-%';
DELETE c FROM room_cleaning c JOIN bookings b ON b.id=c.booking_id WHERE b.message LIKE 'DEMO-REALISTIC-BK-%';
DELETE a FROM appointment_room_assignments a JOIN bookings b ON b.id=a.booking_id WHERE b.message LIKE 'DEMO-REALISTIC-BK-%';
DELETE a FROM appointment_therapist_assignments a JOIN bookings b ON b.id=a.booking_id WHERE b.message LIKE 'DEMO-REALISTIC-BK-%';
DELETE t FROM transactions t JOIN bookings b ON b.id=t.booking_id WHERE b.message LIKE 'DEMO-REALISTIC-BK-%';
DELETE n FROM notifications n JOIN bookings b ON b.user_id=n.user_id AND b.created_at=n.created_at WHERE b.message LIKE 'DEMO-REALISTIC-BK-%';
DELETE a FROM activity a JOIN bookings b ON b.user_id=a.user_id AND b.created_at=a.created_at WHERE b.message LIKE 'DEMO-REALISTIC-BK-%';
DELETE FROM bookings WHERE message LIKE 'DEMO-REALISTIC-BK-%';
DELETE FROM room_maintenance WHERE created_by='Demo Seeder' AND reason='Preventive equipment inspection';
DELETE FROM therapist_leaves WHERE notes='DEMO-REALISTIC sample leave history';
DELETE FROM users WHERE email LIKE 'bella.demo.%@gmail.com';
DELETE FROM admin_log WHERE target='DEMO-REALISTIC' AND action='Demo data imported';
SET FOREIGN_KEY_CHECKS=1;
