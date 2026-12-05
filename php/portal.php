<?php
/* Bella Vista Oasis Spa - customer portal + admin dashboard logic (port of server/portal.js).
   Every customer function takes the user from the SESSION. Every admin function is behind the isAdmin check in api/index.php. */

require_once __DIR__ . '/rooms.php';
require_once __DIR__ . '/payments.php';

const STATUSES = ['PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO-SHOW', 'REJECTED'];
const PREFS = ['bookingReminders' => true, 'emailNotifications' => true, 'promotions' => false];
const CONTENT_KEYS = ['services', 'rooms', 'wellness', 'faqs', 'content', 'team', 'log'];
const REASONS = ['Schedule conflict', 'Change of plans', 'Found another time', 'Other'];
const CONTACTS = ['', 'Email', 'Phone call', 'SMS'];
const TXQ = 'SELECT t.*,b.created_at AS bcreated FROM transactions t JOIN bookings b ON b.id=t.booking_id';
const OVERDUE_CANCEL_REASON = 'OVERDUE: Payment was not received by the scheduled start time.';

function pad($n): string { return str_pad((string)$n, 4, '0', STR_PAD_LEFT); }
function yr(array $r): string { return substr((string)$r['created_at'], 0, 4); }
function bk_ref(array $r): string { return 'BK-' . yr($r) . '-' . pad($r['id']); }
function cus_ref($id): string { return 'CUS-' . pad($id); }
function parse_ref($s, string $p): ?int { return preg_match('/^' . $p . '-(?:\d{4}-)?(\d{1,9})$/D', str($s), $m) ? (int)$m[1] : null; }

function booking_therapists_by_booking(?int $uid = null): array {
  $sql = "SELECT a.booking_id,a.therapist_id,a.status,t.full_name,t.employee_code
          FROM appointment_therapist_assignments a
          JOIN therapists t ON t.id=a.therapist_id
          JOIN bookings b ON b.id=a.booking_id
          WHERE 1=1";
  $params = [];
  if ($uid !== null) { $sql .= ' AND b.user_id=?'; $params[] = $uid; }
  $sql .= ' ORDER BY a.booking_id,a.id';
  $map = [];
  foreach (qa($sql, $params) as $r) {
    $bookingId = (int)$r['booking_id'];
    $map[$bookingId] ??= ['hasHistory' => true, 'therapists' => []];
    if ($r['status'] === 'ASSIGNED') {
      $map[$bookingId]['therapists'][] = [
        'id' => (int)$r['therapist_id'],
        'name' => $r['full_name'],
        'employeeCode' => $r['employee_code']
      ];
    }
  }
  return $map;
}

/* ----- shapes sent to the browser (identical to the Node API) ----- */
function shape_booking(array $r, array $assignedTherapists = []): array {
  $cEnd = null;
  if (!empty($r['time']) && !empty($r['duration']) && is_numeric($r['duration'])) {
    $cEnd = cleaning_end_hm((string)$r['time'], (int)$r['duration']);
  }
  $hasTherapistHistory = !empty($assignedTherapists['hasHistory']);
  $assignedTherapists = $assignedTherapists['therapists'] ?? [];
  if (!$assignedTherapists && !$hasTherapistHistory && !empty($r['therapist_id'])) {
    $assignedTherapists[] = [
      'id' => (int)$r['therapist_id'],
      'name' => $r['therapist_name'] ?? null,
      'employeeCode' => $r['therapist_code'] ?? null
    ];
  }
  $therapistIds = array_column($assignedTherapists, 'id');
  $therapistNames = array_values(array_filter(array_column($assignedTherapists, 'name')));
  $isOverdue = $r['status'] === 'CANCELLED'
    && ($r['cancelled_by'] ?? '') === 'SYSTEM'
    && ($r['cancellation_reason'] ?? '') === OVERDUE_CANCEL_REASON;
  return [
    'id'                 => bk_ref($r),
    'customerId'         => $r['user_id'] ? cus_ref($r['user_id']) : '',
    'name'               => $r['name'],
    'email'              => $r['email'],
    'phone'              => $r['phone'],
    'serviceName'        => $r['service'],
    'date'               => $r['preferred_date'],
    'time'               => $r['time'],
    'duration'           => $r['duration'],
    'guests'             => (int)($r['guests'] ?? 1),
    'amount'             => (float)$r['amount'],
    'status'             => $r['status'],
    'message'            => (string)$r['message'],
    'cancelReason'       => $r['cancellation_reason'] ?: $r['cancel_reason'],
    'cancelledAt'        => !empty($r['cancelled_at']) ? iso($r['cancelled_at']) : null,
    'cancelledBy'        => $r['cancelled_by'] ?? null,
    'originalDate'       => $r['original_date'] ?? null,
    'originalTime'       => $r['original_time'] ?? null,
    'rescheduledAt'      => !empty($r['rescheduled_at']) ? iso($r['rescheduled_at']) : null,
    'rescheduledBy'      => $r['rescheduled_by'] ?? null,
    'roomId'             => $r['room_id'] ?? null,
    'roomName'           => $r['room_name'] ?? ($r['room_id'] ?? null),
    'therapistId'        => $therapistIds[0] ?? null,
    'therapistName'      => $therapistNames ? implode(', ', $therapistNames) : ($hasTherapistHistory ? null : ($r['therapist_name'] ?? null)),
    'therapistIds'       => $therapistIds,
    'therapistNames'     => $therapistNames,
    'therapists'         => $assignedTherapists,
    'packageId'          => !empty($r['package_id']) ? (int)$r['package_id'] : null,
    'packageName'        => $r['package_name'] ?? null,
    'packageCode'        => $r['package_code'] ?? null,
    'paymentStatus'      => $r['payment_status'] ?? 'UNPAID',
    'isOverdue'          => $isOverdue,
    'paidAmount'         => (float)($r['paid_amount'] ?? 0.0),
    'downpaymentRequired'=> (float)($r['downpayment_required'] ?? 0.0),
    'remainingBalance'   => in_array($r['status'], ['CANCELLED', 'REJECTED'], true) || in_array($r['payment_status'] ?? '', ['REFUNDED', 'FORFEITED'], true) ? 0.0 : max(0.0, (float)$r['amount'] - (float)($r['paid_amount'] ?? 0.0)),
    'rawId'              => (int)$r['id'],
    'numericId'          => (int)$r['id'],
    'cleaningEnd'        => $cEnd,
    'archived'           => (bool)$r['archived'],
    'hiddenForCustomer'  => (bool)($r['hidden_for_customer'] ?? 0),
    'createdAt'          => iso($r['created_at']),
    'updatedAt'          => iso($r['updated_at'])
  ];
}
function shape_txn(array $r): array {
  return [
    'id'                 => 'TXN-' . yr($r) . '-' . pad($r['id']),
    'numericId'          => (int)$r['id'],
    'rawId'              => (int)$r['id'],
    'transactionRef'     => clean_ref($r['transaction_reference'] ?? null) ?? ('TXN-' . yr($r) . '-' . pad($r['id'])),
    'transaction_reference' => clean_ref($r['transaction_reference'] ?? null) ?? ('TXN-' . yr($r) . '-' . pad($r['id'])),
    'customerId'         => $r['user_id'] ? cus_ref($r['user_id']) : '',
    'bookingId'          => 'BK-' . substr((string)($r['bcreated'] ?? $r['created_at']), 0, 4) . '-' . pad($r['booking_id']),
    'rawBookingId'       => (int)$r['booking_id'],
    'description'        => $r['description'],
    'amount'             => (float)$r['amount'],
    'paymentMethod'      => $r['payment_method'] ?? 'CASH_AT_SPA',
    'payment_method'     => $r['payment_method'] ?? 'CASH_AT_SPA',
    'paymentMethodLabel' => format_payment_method($r['payment_method'] ?? 'CASH_AT_SPA'),
    'transactionType'    => $r['transaction_type'] ?? 'DOWNPAYMENT',
    'receiptNumber'      => clean_ref($r['receipt_number'] ?? null),
    'receipt_number'     => clean_ref($r['receipt_number'] ?? null),
    'notes'              => $r['notes'] ?? '',
    'refundReason'       => $r['refund_reason'] ?? '',
    'processedAt'        => !empty($r['processed_at']) ? iso($r['processed_at']) : null,
    'status'             => $r['status'],
    'createdAt'          => iso($r['created_at'])
  ];
}
function shape_customer(array $u): array {
  return ['id' => cus_ref($u['id']), 'fullName' => $u['full_name'], 'email' => $u['email'], 'phone' => $u['phone'], 'birthday' => $u['birthday'], 'contact' => $u['contact'],
    'role' => $u['role'], 'active' => (bool)$u['active'], 'createdAt' => iso($u['created_at']), 'preferences' => array_merge(PREFS, jparse($u['prefs'], []))];
}

/* ----- shared actions (used by customers and by the admin) ----- */
function act($uid, string $text): void { if ($uid) run('INSERT INTO activity(user_id,text,created_at) VALUES(?,?,?)', [$uid, $text, now()]); }
function notify($uid, string $text): void { if ($uid) run('INSERT INTO notifications(user_id,text,is_read,created_at) VALUES(?,?,0,?)', [$uid, $text, now()]); }
function sync_txn(array $b): void {
  // Phase 6: Recalculate authoritative server-side payment summary and status
  calculate_booking_payment_summary((int)$b['id']);
}
function booking_created(array $b): void {
  act($b['user_id'], 'Reservation created: ' . $b['service']);
  notify($b['user_id'], 'Your reservation request was received. The spa will confirm it.');
  sync_txn($b);
}
function set_status(int $id, string $status, string $reason = '', ?string $by = null, bool $adminCancellation = false): array {
  $params = [$status, $reason, $reason, $reason, $reason];
  $sql = "UPDATE bookings SET status=?, cancel_reason=CASE WHEN ?<>'' THEN ? ELSE cancel_reason END, cancellation_reason=CASE WHEN ?<>'' THEN ? ELSE cancellation_reason END";
  if ($status === 'CANCELLED') {
    $sql .= ", cancelled_at=?, cancelled_by=?";
    $params[] = now();
    $params[] = $by ?: 'SYSTEM';
  }
  $sql .= " WHERE id=?";
  $params[] = $id;
  run($sql, $params);
  $b = q1('SELECT * FROM bookings WHERE id=?', [$id]);
  $m = [
    'CONFIRMED'   => ['Reservation confirmed', 'Your reservation has been confirmed. You can now pay your downpayment from My Account.'],
    'IN_PROGRESS' => ['Treatment in progress', 'Your treatment session is now in progress.'],
    'COMPLETED'   => ['Booking completed', 'Thank you for visiting. Your booking is completed.'],
    'CANCELLED'   => ['Reservation cancelled', 'Your reservation was cancelled.'],
    'REJECTED'    => ['Reservation declined', 'Your reservation request was declined.'],
    'NO-SHOW'     => ['Marked as no-show', 'Your reservation was marked as a no-show.']
  ][$status] ?? null;
  if ($status === 'CANCELLED' && $reason === OVERDUE_CANCEL_REASON) {
    $m = ['Reservation overdue and cancelled', 'Your reservation was automatically cancelled because payment was not received by its scheduled start time. It is marked overdue.'];
  }
  if ($m && !empty($b['user_id'])) { act($b['user_id'], $m[0] . ': ' . $b['service']); notify($b['user_id'], $m[1]); }
  if (!in_array($status, ['PENDING', 'CONFIRMED', 'IN_PROGRESS'], true)) {
    run("UPDATE reschedule_requests SET status='WITHDRAWN',decided_at=? WHERE booking_id=? AND status='PENDING'", [now(), $id]);
    // A COMPLETED treatment keeps its room assignment and cleaning record: the room must still show CLEANING and stay
    // blocked until the cleaning period ends. Only bookings that never take place free the room.
    if (in_array($status, ['CANCELLED', 'REJECTED', 'NO-SHOW'], true)) release_booking_resources($id, $by ?: 'SYSTEM');
    run("UPDATE transactions SET status='CANCELLED' WHERE booking_id=? AND status='PENDING'", [$id]);

    // Phase 6: Late cancellation check for downpayment forfeiture (< 24 hours notice)
    if ($status === 'CANCELLED' && !$adminCancellation && !empty($b['preferred_date']) && !empty($b['time'])) {
      $apptT = appt_ts($b['preferred_date'], $b['time']);   // Manila time, not the PHP server's timezone
      $diffH = ($apptT - time()) / 3600.0;
      if ($diffH < 24.0 && late_forfeiture_enabled()) {
        forfeit_demo_downpayment($id, 'Late cancellation (< 24h notice)', $by ?: 'SYSTEM');
      }
    }
  }
  sync_txn($b);
  return $b;
}

/* ======================= public booking API ======================= */
function api_create_booking(array $user, array $b): void {
  if (mail_enabled() && !$user['emailVerified']) fail('Please verify your email address before making a reservation.', 403, ['code' => 'verify_required']);
  $service = !empty($b['service']) ? clean_name($b['service']) : 'Not sure yet';
  $date = str($b['date'] ?? '');
  $time = str($b['time'] ?? '');
  $phone = trim(str($b['phone'] ?? ''));
  $msg = clean_text($b['message'] ?? '', 1000);

  // Validate service duration (Part 4: do not invent duration for 'Not sure yet' or unconfigured services)
  $vd = validate_service_duration($service, $b['duration'] ?? null, true);
  if (!$vd['ok']) {
    fail($vd['error'], 400, ['field' => $vd['field'], 'code' => $vd['code']]);
  }
  $dur = (string)$vd['minutes'];

  // Validate guest count (Part 6)
  $vg = validate_guests($b['guests'] ?? 1);
  if (!$vg['ok']) {
    fail($vg['error'], 400, ['field' => $vg['field'], 'code' => $vg['code']]);
  }
  $guests = $vg['guests'];

  if (!is_date($date) || $date < today()) fail('Choose a date from today onward.', 400, ['field' => 'date']);
  if (!is_phone($phone)) fail('Phone number must contain 11 digits (09…) or 12 digits (639…).', 400, ['field' => 'phone']);
  $phone = format_phone($phone);
  if ($time === '') fail('Choose a time for your appointment.', 400, ['field' => 'time']);
  if (!is_time($time)) fail('Choose an available time.', 400, ['field' => 'time']);

  // BR-12: Acceptance of Terms and Conditions
  if (empty($b['agreeTerms'])) {
    fail('You must review and accept the Terms and Conditions before requesting an appointment.', 400, ['field' => 'agreeTerms', 'code' => 'terms_required']);
  }

  // BR-13, T&C 03, 17, 20: Completion and confirmation of Health Declaration
  if (empty($b['agreeHealth'])) {
    fail('Please confirm your health declaration before submitting your booking.', 400, ['field' => 'agreeHealth', 'code' => 'health_declaration_required']);
  }

  // BR-11, BR-50: Calculate official booking amount from service, duration, and guests
  $amount = get_service_price($service, (int)$dur, $guests);
  if ($amount <= 0) fail("No price is configured for $service ($dur min). Please contact the spa.", 400, ['field' => 'duration', 'code' => 'price_not_configured']);

  // Protection against duplicate booking submissions
  $dup = q1("SELECT id FROM bookings WHERE user_id=? AND service=? AND preferred_date=? AND time=? AND created_at >= (UTC_TIMESTAMP() - INTERVAL 60 SECOND)",
            [$user['id'], $service, $date, $time]);
  if ($dup) {
    fail('A reservation request for this service and time was already submitted. Please check your bookings.', 409, ['code' => 'duplicate_booking']);
  }

  $t = now();
  /*
   * The selected room is checked inside the same day lock as the booking write.
   * This prevents one room from being reserved twice while still allowing
   * other rooms to accept appointments at the same time.
   */
  $requestedRoomForLock = trim((string)($b['selectedRoomCode'] ?? $b['roomCode'] ?? $b['selectedRoomId'] ?? $b['roomId'] ?? $b['accommodation'] ?? 'auto'));
  $row = guard_slot($date, $time, $service, $dur, null, true, function () use ($user, $service, $date, $time, $dur, $guests, $amount, $phone, $msg, $t, $b) {
    $uName = $user['fullName'] ?? $user['full_name'] ?? 'Guest';

    // The room is decided on the server: a room the customer picked must be valid, free and large enough, otherwise
    // the booking is refused. Nothing is ever swapped for another room without telling the customer.
    $reqRoom = trim((string)($b['selectedRoomCode'] ?? $b['roomCode'] ?? $b['selectedRoomId'] ?? $b['roomId'] ?? $b['accommodation'] ?? 'auto'));
    $rm = resolve_booking_room($reqRoom, $service, (int)$dur, (int)$guests, $date, $time);
    $assignedRoomCode = $rm['room_code'];
    $assignedRoomId = (int)$rm['id'];
    $pkg = resolve_booking_package($b, $rm, (int)$guests);
    $total = booking_total_with_package((float)$amount, $pkg, (int)$guests);

    run('INSERT INTO bookings(user_id,name,email,service,preferred_date,time,duration,guests,amount,phone,message,status,room_id,package_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [$user['id'], $uName, $user['email'], $service, $date, $time, $dur, $guests, $total, $phone, $msg, 'PENDING', $assignedRoomCode, $pkg['id'] ?? null, $t, $t]);
    $newBk = q1('SELECT * FROM bookings WHERE id=?', [last_id()]);
    if (!$newBk) throw new RuntimeException('The reservation could not be saved.');

    // These writes are part of the same transaction as the booking. If any of them fails nothing is kept and the
    // customer gets an error, instead of a reservation without a room.
    $endTime = appt_end_hm($time, (int)$dur);
    $cleanEndTime = cleaning_end_hm($time, (int)$dur);
    try {
      run('INSERT INTO appointment_room_assignments (booking_id, room_id, assigned_date, start_time, end_time, cleaning_end_time, status, assigned_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [$newBk['id'], $assignedRoomId, $date, $time, $endTime, $cleanEndTime, 'ASSIGNED', 'Online Booking']);
      run('INSERT INTO room_cleaning (room_id, booking_id, cleaning_date, start_time, end_time, status, cleaned_by, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [$assignedRoomId, $newBk['id'], $date, $endTime, $cleanEndTime, 'SCHEDULED', '', 'Automated post-treatment sanitization (' . buffer_minutes() . ' min buffer)']);
      calculate_booking_payment_summary((int)$newBk['id']);   // fixes the amount, downpayment and payment status from the start
    } catch (Throwable $e) {
      error_log('[bellavista] booking resource assignment failed: ' . $e->getMessage());
      throw $e;
    }
    $newBk = q1('SELECT * FROM bookings WHERE id=?', [$newBk['id']]);

    return $newBk;
  }, (int)$user['id'], $guests, $requestedRoomForLock);

  // First booking saves the number to the customer's profile; later bookings prefill it. A different number on a later booking is used for that booking only.
  run("UPDATE users SET phone=? WHERE id=? AND (phone IS NULL OR phone='')", [$phone, $user['id']]);
  $ref = bk_ref($row);
  booking_created($row);
  $to = (string)cfg('NOTIFY_EMAIL');
  if ($to !== '' && (mail_enabled() || mail_dev_log())) {
    try { send_mail($to, 'New appointment request ' . $ref, "{$user['fullName']} <{$user['email']}>\nPhone: $phone\nService: $service\nDuration: {$dur} min\nGuests: $guests\nAmount: ₱" . number_format($amount, 2) . "\nPreferred date: $date $time\n\n$msg"); }
    catch (Throwable $e) { error_log('notify error: ' . $e->getMessage()); }
  }
  out(['ok' => true, 'booking' => ['id' => $ref, 'service' => $service, 'date' => $date, 'time' => $time, 'duration' => $dur, 'guests' => $guests, 'amount' => (float)$row['amount'], 'roomId' => $row['room_id'] ?? null, 'packageId' => !empty($row['package_id']) ? (int)$row['package_id'] : null, 'status' => 'PENDING']], 201);
}
/* Authoritative price preview for the booking form: the same functions api_create_booking() uses, so what the customer
   confirms is what is stored. Read-only; no room availability is checked here (that happens when the booking is saved). */
function api_booking_quote(array $q): void {
  $service = !empty($q['service']) ? clean_name($q['service']) : '';
  $vd = validate_service_duration($service, $q['duration'] ?? null, true);
  if (!$vd['ok']) fail($vd['error'], 400, ['field' => $vd['field'], 'code' => $vd['code']]);
  $vg = validate_guests($q['guests'] ?? 1);
  if (!$vg['ok']) fail($vg['error'], 400, ['field' => $vg['field'], 'code' => $vg['code']]);
  $dur = (int)$vd['minutes']; $guests = (int)$vg['guests'];
  $treatment = get_service_price($service, $dur, $guests);
  if ($treatment <= 0) fail("No price is configured for $service ($dur min).", 400, ['field' => 'duration', 'code' => 'price_not_configured']);
  $pkg = null;
  $req = trim((string)($q['roomCode'] ?? ''));
  if ($req !== '' && strtolower($req) !== 'auto') {
    $rm = ctype_digit($req) ? get_room_by_id((int)$req) : get_room_by_code(strtoupper($req));
    if ($rm) $pkg = resolve_booking_package($q, $rm, $guests);
  } else {
    // room still "auto": the booking save links an explicitly sent package (its category is checked against the room it picks)
    $ref = trim((string)($q['packageCode'] ?? ''));
    if ($ref !== '') {
      $pkg = get_package_by_code(strtoupper($ref));
      if (!$pkg || $pkg['package_status'] !== 'ACTIVE') fail('The selected package is not available right now.', 409, ['field' => 'package', 'code' => 'package_inactive']);
      if ($guests < (int)$pkg['min_guests'] || $guests > (int)$pkg['max_capacity']) fail("Package {$pkg['name']} does not fit $guests guest(s).", 400, ['field' => 'package', 'code' => 'package_capacity']);
    }
  }
  $total = booking_total_with_package($treatment, $pkg, $guests);
  $dp = required_downpayment($total);
  out(['ok' => true, 'quote' => [
    'service' => $service, 'duration' => $dur, 'guests' => $guests,
    'treatmentAmount' => round($treatment, 2),
    'packageAmount' => round($total - $treatment, 2), 'packageName' => $pkg['name'] ?? null,
    'totalAmount' => $total, 'downpaymentRequired' => $dp, 'balanceDue' => round($total - $dp, 2),
    'downpaymentPercentage' => get_downpayment_setting(), 'minDownpayment' => get_min_downpayment(),
  ]]);
}
/* The customer's most recent booking (any status), used to pre-fill the next booking form. */
function api_last_booking(array $user): void {
  $r = q1("SELECT service, duration, message FROM bookings WHERE user_id=? AND service<>'' AND service<>'Not sure yet' ORDER BY id DESC LIMIT 1", [$user['id']]);
  out(['ok' => true, 'last' => $r ? ['service' => $r['service'], 'duration' => (string)$r['duration'], 'message' => (string)$r['message']] : null]);
}
function api_list_my_bookings(array $user): void {
  $rows = qa('SELECT id,service,preferred_date AS date,time,status,created_at FROM bookings WHERE user_id=? ORDER BY id DESC', [$user['id']]);
  out(['bookings' => array_map(fn($r) => ['id' => (int)$r['id'], 'service' => $r['service'], 'date' => $r['date'], 'time' => $r['time'], 'status' => $r['status'], 'createdAt' => iso($r['created_at'])], $rows)]);
}

/* ======================= customer portal ======================= */
/* Cancel confirmed, completely unpaid bookings at their scheduled start. The shared booking lock prevents a payment
   submitted at the same time from racing the cancellation; set_status() sends the customer notification and releases resources. */
function auto_cancel_overdue_bookings(?int $uid = null): void {
  $sql = "SELECT * FROM bookings WHERE archived=0 AND status='CONFIRMED' AND payment_status='UNPAID' AND preferred_date<>'' AND time<>'' AND preferred_date<=?";
  $par = [today()];
  if ($uid !== null) { $sql .= ' AND user_id=?'; $par[] = $uid; }
  foreach (qa($sql, $par) as $r) {
    $lock = try_booking_lock((int)$r['id']);
    if (!$lock) continue;
    $cancelled = tx(function () use ($r) {
      $current = q1('SELECT * FROM bookings WHERE id=? FOR UPDATE', [$r['id']]);
      if (!$current || $current['status'] !== 'CONFIRMED' || $current['payment_status'] !== 'UNPAID') return null;
      $scheduledAt = appt_ts($current['preferred_date'], $current['time']);
      if ($scheduledAt <= 0 || $scheduledAt > time()) return null;
      set_status((int)$current['id'], 'CANCELLED', OVERDUE_CANCEL_REASON, 'SYSTEM');
      return $current;
    });
    if ($cancelled) {
      admin_log(null, 'Unpaid booking marked overdue', bk_ref($cancelled), 'Payment was not received by the scheduled start time', 'System');
    }
  }
}

/* Auto-complete: a fully PAID booking that is CONFIRMED or IN_PROGRESS is marked COMPLETED once its scheduled time + duration has passed.
   Both time-based updates use set_status() so notifications, activity log, resource release and payment sync stay consistent.
   Runs lazily (no cron): for one customer when they load their portal, and for everyone (throttled to once a minute) when admin loads data. */
function auto_complete_bookings(?int $uid = null): void {
  try {
    if ($uid === null) {   // global sweep: at most once per minute
      $f = __DIR__ . '/../data/autocomplete.stamp';
      if (is_file($f) && time() - (int)@filemtime($f) < 60) return;
      @touch($f);
    }
    auto_cancel_overdue_bookings($uid);
    $sql = "SELECT * FROM bookings WHERE archived=0 AND status IN ('CONFIRMED','IN_PROGRESS') AND payment_status='PAID' AND preferred_date<>'' AND time<>'' AND preferred_date<=?";
    $par = [today()];
    if ($uid !== null) { $sql .= ' AND user_id=?'; $par[] = $uid; }
    foreach (qa($sql, $par) as $r) {
      $dur = is_numeric($r['duration']) ? (int)$r['duration'] : 0;
      if ($dur <= 0) continue;                                   // unknown length: leave it to the admin
      if (appt_ts($r['preferred_date'], $r['time']) + $dur * 60 > time()) continue;   // still running or not started
      set_status((int)$r['id'], 'COMPLETED', '', 'SYSTEM');
      admin_log(null, 'Booking auto-completed', bk_ref($r), 'Paid and past scheduled end time', 'System');
    }
  } catch (Throwable $e) { error_log('auto_complete_bookings: ' . $e->getMessage()); }   // never break the page over this
}
function portal_snapshot(int $uid): array {
  auto_complete_bookings($uid);
  $u = q1('SELECT * FROM users WHERE id=?', [$uid]); $cid = cus_ref($uid);
  return ['portal' => [
    'customer' => shape_customer($u),
    'bookings' => portal_bookings($uid),
    'txns' => array_map('shape_txn', qa(TXQ . ' WHERE t.user_id=? ORDER BY t.id DESC', [$uid])),
    'notifs' => array_map(fn($n) => ['id' => (int)$n['id'], 'customerId' => $cid, 'text' => $n['text'], 'read' => (bool)$n['is_read'], 'at' => iso($n['created_at'])],
                          qa('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100', [$uid])),
    'activity' => array_map(fn($a) => ['customerId' => $cid, 'text' => $a['text'], 'at' => iso($a['created_at'])],
                            qa('SELECT * FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 100', [$uid])),
    'favs' => array_column(qa('SELECT item_key FROM favorites WHERE user_id=?', [$uid]), 'item_key'),
    'catalog' => catalog()]];
}
function portal_fresh(array $user, array $extra = []): void { out(['ok' => true] + portal_snapshot($user['id']) + $extra); }

function portal_profile(array $user, array $b): void {
  $name = clean_name($b['fullName'] ?? ''); $phone = trim(str($b['phone'] ?? '')); $bday = str($b['birthday'] ?? ''); $contact = str($b['contact'] ?? '');
  if ($name === '') fail('Enter your full name.', 400, ['field' => 'fullName']);
  if (mb_strlen($name) > 100) fail('Name is too long.', 400, ['field' => 'fullName']);
  if ($phone !== '' && !is_phone($phone)) fail('Phone number must contain 11 digits (09…) or 12 digits (639…).', 400, ['field' => 'phone']);
  if ($phone !== '') $phone = format_phone($phone);
  if ($bday !== '' && (!is_date($bday) || $bday > today())) fail('Enter a valid birthday.', 400, ['field' => 'birthday']);
  if (!in_array($contact, CONTACTS, true)) fail('Choose a valid contact method.', 400, ['field' => 'contact']);
  run('UPDATE users SET full_name=?,phone=?,birthday=?,contact=? WHERE id=?', [$name, $phone, $bday, $contact, $user['id']]);
  act($user['id'], 'Profile updated');
  portal_fresh($user);
}
/* The customer chose to make the number from a booking their default. Only the phone changes. */
function portal_set_phone(array $user, array $b): void {
  $phone = trim(str($b['phone'] ?? ''));
  if (!is_phone($phone)) fail('Phone number must contain 11 digits (09…) or 12 digits (639…).', 400, ['field' => 'phone']);
  run('UPDATE users SET phone=? WHERE id=?', [format_phone($phone), $user['id']]);
  act($user['id'], 'Default phone number updated');
  portal_fresh($user);
}
function portal_preferences(array $user, array $b): void {
  $p = []; foreach (PREFS as $k => $d) $p[$k] = is_bool($b[$k] ?? null) ? $b[$k] : $d;
  run('UPDATE users SET prefs=? WHERE id=?', [json_encode($p), $user['id']]);
  portal_fresh($user);
}
function portal_cancel(array $user, string $ref, array $b): void {
  $id = parse_ref($ref, 'BK');
  $row = $id ? q1('SELECT * FROM bookings WHERE id=? AND user_id=?', [$id, $user['id']]) : null;   // ownership enforced here
  if (!$row) fail('Booking not found.', 404);
  if (!in_array($row['status'], ['PENDING', 'CONFIRMED'], true)) {
    fail('Only pending or confirmed appointments can be cancelled online.', 400);
  }

  // Part 7: 24-hour customer cancellation policy
  $pol = validate_24h_policy($row['preferred_date'], $row['time']);
  if (!$pol['ok']) {
    fail($pol['error'], 400, ['code' => 'cancellation_cutoff_passed', 'policy' => '24h_cancellation']);
  }

  $r = clean_text($b['reason'] ?? 'Customer cancelled online', 300);

  // One request at a time per booking; re-read the booking now that the lock is held.
  $lock = booking_lock((int)$row['id']);
  $row = q1('SELECT * FROM bookings WHERE id=? AND user_id=?', [$id, $user['id']]);
  if (!$row || !in_array($row['status'], ['PENDING', 'CONFIRMED'], true)) fail('This appointment was already changed. Please refresh.', 409);

  // The booking is cancelled FIRST, then any money paid is refunded (so the customer sees "cancelled" before "refund").
  // Both steps are one transaction: a failed refund also undoes the cancellation.
  $refundResult = tx(function () use ($row, $r) {
    set_status((int)$row['id'], 'CANCELLED', $r, 'CUSTOMER');
    $summary = calculate_booking_payment_summary((int)$row['id']);
    if ($summary['netPaid'] <= 0) return null;
    $origTxn = q1("SELECT payment_method FROM transactions WHERE booking_id = ? AND status = 'PAID' AND transaction_type IN ('DOWNPAYMENT', 'BALANCE_PAYMENT', 'FULL_PAYMENT') ORDER BY id DESC LIMIT 1", [(int)$row['id']]);
    return process_demo_refund((int)$row['id'], (float)$summary['netPaid'], 'Customer cancellation refund: ' . $r, 'CUSTOMER', $origTxn['payment_method'] ?? 'GCASH_DEMO');
  });
  portal_fresh($user, $refundResult ? ['refund' => $refundResult] : []);
}
function portal_read_all(array $user): void { run('UPDATE notifications SET is_read=1 WHERE user_id=?', [$user['id']]); portal_fresh($user); }
function portal_favorite(array $user, array $b): void {
  $k = str($b['key'] ?? ''); $c = catalog(); $ok = false;
  foreach ($c['services'] as $s) if ('s:' . $s['name'] === $k) $ok = true;
  foreach ($c['rooms'] as $r) if ('r:' . $r['name'] === $k) $ok = true;
  if (!$ok) fail('Unknown item.');
  if (q1('SELECT 1 AS x FROM favorites WHERE user_id=? AND item_key=?', [$user['id'], $k])) run('DELETE FROM favorites WHERE user_id=? AND item_key=?', [$user['id'], $k]);
  else run('INSERT INTO favorites(user_id,item_key) VALUES(?,?)', [$user['id'], $k]);
  portal_fresh($user);
}
function portal_password(array $user, array $b): void {
  $u = q1('SELECT * FROM users WHERE id=?', [$user['id']]);
  $cur = $b['current'] ?? null;
  $good = is_string($cur) && mb_strlen($cur) <= MAX_PW && pw_verify($cur, $u['password_hash']);
  if (!$good) fail('Current password is incorrect.', 400, ['field' => 'current']);
  $pe = pw_error($b['next'] ?? null); if ($pe) fail($pe, 400, ['field' => 'next']);
  if (($b['confirm'] ?? null) !== $b['next']) fail('Passwords do not match.', 400, ['field' => 'confirm']);
  $keep = $_COOKIE[cookie_name()] ?? '';
  run('UPDATE users SET password_hash=? WHERE id=?', [pw_hash($b['next']), $user['id']]);
  run('DELETE FROM sessions WHERE user_id=? AND token_hash<>?', [$user['id'], is_string($keep) && $keep !== '' ? sha($keep) : '']);   // other devices are signed out
  act($user['id'], 'Password changed');
  if (!empty($user['isAdmin'])) admin_log($user['id'], 'Password changed');
  out(['ok' => true]);
}
function portal_hide(array $user, string $ref): void {   // hides a finished booking from the customer's own view; the record stays for the spa
  $id = parse_ref($ref, 'BK');
  $row = $id ? q1('SELECT * FROM bookings WHERE id=? AND user_id=?', [$id, $user['id']]) : null;   // ownership enforced here
  if (!$row) fail('Booking not found.', 404);
  if (!in_array($row['status'], ['COMPLETED', 'CANCELLED', 'NO-SHOW'], true)) fail('Only completed or cancelled bookings can be hidden.');
  run('UPDATE bookings SET hidden_for_customer=1 WHERE id=?', [$id]);
  act($user['id'], 'Hid booking from view: ' . $row['service']);
  portal_fresh($user);
}
function portal_clear(array $user): void {   // removes only notifications and favorites; booking, payment and activity history stay
  foreach (['notifications', 'favorites'] as $t) run("DELETE FROM $t WHERE user_id=?", [$user['id']]);
  portal_fresh($user);
}

/* ======================= reschedule requests and reviews (customer side) ======================= */
function shape_resched(array $r): array {
  return [
    'id'           => (int)$r['id'],
    'date'         => $r['new_date'],
    'time'         => $r['new_time'],
    'originalDate' => $r['original_date'] ?? null,
    'originalTime' => $r['original_time'] ?? null,
    'reason'       => $r['reason'],
    'status'       => $r['status'],
    'adminNote'    => $r['admin_note'],
    'decidedBy'    => $r['decided_by'] ?? null,
    'decidedAt'    => !empty($r['decided_at']) ? iso($r['decided_at']) : null,
    'createdAt'    => iso($r['created_at'])
  ];
}
function portal_bookings(int $uid): array {
  $rows = qa('SELECT b.*, pk.name AS package_name, pk.package_code FROM bookings b LEFT JOIN packages pk ON pk.id=b.package_id WHERE b.user_id=? AND b.hidden_for_customer=0 ORDER BY b.preferred_date DESC,b.time DESC,b.id DESC', [$uid]);
  $therapistsByBooking = booking_therapists_by_booking($uid);
  $rs = []; foreach (qa('SELECT * FROM reschedule_requests WHERE user_id=? ORDER BY id', [$uid]) as $r) $rs[(int)$r['booking_id']] = $r;   // the newest request per booking wins
  $rv = []; foreach (qa('SELECT * FROM reviews WHERE user_id=?', [$uid]) as $r) $rv[(int)$r['booking_id']] = $r;

  // Aggregate transaction history per booking
  $txRows = qa("SELECT booking_id, transaction_type, status, amount FROM transactions WHERE user_id=? AND status='PAID'", [$uid]);
  $txMap = [];
  foreach ($txRows as $tx) {
    $bid = (int)$tx['booking_id'];
    if (!isset($txMap[$bid])) {
      $txMap[$bid] = ['paid' => 0.0, 'refunded' => 0.0];
    }
    $amt = (float)$tx['amount'];
    if ($tx['transaction_type'] === 'REFUND') {
      $txMap[$bid]['refunded'] += $amt;
    } else {
      $txMap[$bid]['paid'] += $amt;
    }
  }

  return array_map(function ($b) use ($rs, $rv, $txMap, $therapistsByBooking) {
    $id = (int)$b['id'];
    $o = shape_booking($b, $therapistsByBooking[$id] ?? []); $v = $rv[$id] ?? null;
    $o['reschedule'] = isset($rs[$id]) ? shape_resched($rs[$id]) : null;
    $o['review'] = $v ? ['rating' => (int)$v['rating'], 'comment' => $v['comment'], 'createdAt' => iso($v['created_at'])] : null;
    $txInfo = $txMap[$id] ?? ['paid' => (float)($b['paid_amount'] ?? 0.0), 'refunded' => 0.0];
    $o['totalPaid'] = (float)$txInfo['paid'];
    $o['totalRefunded'] = (float)$txInfo['refunded'];
    $o['netPaid'] = max(0.0, round($txInfo['paid'] - $txInfo['refunded'], 2));
    if (in_array($b['status'], ['CANCELLED', 'REJECTED'], true) || in_array($b['payment_status'] ?? '', ['REFUNDED', 'FORFEITED'], true)) {
      $o['remainingBalance'] = 0.0;
      $o['outstandingAmount'] = 0.0;
      $o['isPayable'] = false;
    } else {
      $o['remainingBalance'] = max(0.0, (float)$b['amount'] - $o['netPaid']);
      $o['outstandingAmount'] = $o['remainingBalance'];
      $o['isPayable'] = ($o['outstandingAmount'] > 0.0 && in_array($b['status'], ['PENDING', 'CONFIRMED'], true));
    }
    return $o;
  }, $rows);
}
function own_booking(array $user, string $ref): array {
  $id = parse_ref($ref, 'BK'); $row = $id ? q1('SELECT * FROM bookings WHERE id=? AND user_id=?', [$id, $user['id']]) : null;   // ownership enforced here
  if (!$row) fail('Booking not found.', 404);
  return $row;
}
function portal_reschedule(array $user, string $ref, array $b): void {
  $row = own_booking($user, $ref); $id = (int)$row['id'];
  if (!in_array($row['status'], ['PENDING', 'CONFIRMED'], true) || $row['archived']) {
    fail('This reservation can no longer be rescheduled online. Please contact the spa.');
  }

  // Part 7: 24-hour customer rescheduling policy calculated using the ORIGINAL appointment date and time
  $pol = validate_24h_policy($row['preferred_date'], $row['time']);
  if (!$pol['ok']) {
    fail($pol['error'], 400, ['code' => 'reschedule_cutoff_passed', 'policy' => '24h_rescheduling']);
  }

  if (q1("SELECT 1 AS x FROM reschedule_requests WHERE booking_id=? AND status='PENDING'", [$id])) {
    fail('You already have a reschedule request waiting for the spa.');
  }
  $n = q1('SELECT COUNT(*) AS n FROM reschedule_requests WHERE booking_id=?', [$id]);
  $maxResched = cfg_int('MAX_RESCHEDULE_REQUESTS', 3, 1, 10);
  if ($n && (int)$n['n'] >= $maxResched) {
    fail("This booking has reached the limit of $maxResched reschedule requests. Please contact the spa.");
  }

  $date = str($b['date'] ?? '');
  $time = str($b['time'] ?? '');
  $reason = clean_text($b['reason'] ?? '', 300);

  if (!is_date($date) || $date < today()) fail('Choose a date from today onward.', 400, ['field' => 'date']);
  if (!is_time($time)) fail('Choose an available time.', 400, ['field' => 'time']);
  if ($date === $row['preferred_date'] && $time === $row['time']) fail('Choose a different date or time.', 400, ['field' => 'time']);

  $dur = $row['duration'] !== '' ? (string)$row['duration'] : null;
  // Checked with the booking's real guest count against ANY compatible room ('any'), the same rule the admin approval uses:
  // the booking keeps its room when that room is free at the new time, otherwise it moves to another free room.
  $e = slot_error($date, $time, $row['service'], $dur, $id, true, null, (int)$user['id'], (int)($row['guests'] ?? 1), 'any');
  if ($e && $e[2] === 'room_occupied') $e[0] = 'No treatment room is free at that time, including cleaning. Please choose another time.';
  if ($e) slot_fail($e);

  run('INSERT INTO reschedule_requests(booking_id,user_id,new_date,new_time,original_date,original_time,reason,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
      [$id, $user['id'], $date, $time, $row['preferred_date'], $row['time'], $reason, 'PENDING', now()]);
  act($user['id'], 'Reschedule requested: ' . $row['service']);
  notify($user['id'], 'Your reschedule request was sent. The spa will review it. Your current time stays until it is approved.');
  $to = (string)cfg('NOTIFY_EMAIL');
  if ($to !== '' && (mail_enabled() || mail_dev_log())) {
    try { send_mail($to, 'Reschedule request ' . bk_ref($row), "{$user['fullName']} <{$user['email']}>\nFrom: {$row['preferred_date']} {$row['time']}\nTo: $date $time\n\n$reason"); }
    catch (Throwable $ex) { error_log('notify error: ' . $ex->getMessage()); }
  }
  portal_fresh($user);
}
function portal_withdraw_reschedule(array $user, string $rid): void {
  $r = ctype_digit($rid) ? q1('SELECT * FROM reschedule_requests WHERE id=? AND user_id=?', [(int)$rid, $user['id']]) : null;   // ownership enforced here
  if (!$r) fail('Request not found.', 404);
  if ($r['status'] !== 'PENDING') fail('This request has already been answered.');
  run("UPDATE reschedule_requests SET status='WITHDRAWN',decided_at=? WHERE id=?", [now(), $r['id']]);
  act($user['id'], 'Reschedule request withdrawn');
  portal_fresh($user);
}
function portal_review(array $user, string $ref, array $b): void {
  $row = own_booking($user, $ref);
  if ($row['status'] !== 'COMPLETED') fail('You can leave a review once your visit is completed.');
  if (q1('SELECT 1 AS x FROM reviews WHERE booking_id=?', [$row['id']])) fail('You already reviewed this visit. Thank you!');
  $rt = $b['rating'] ?? null; $rt = (is_int($rt) || (is_string($rt) && ctype_digit($rt))) ? (int)$rt : 0;
  if ($rt < 1 || $rt > 5) fail('Please choose a rating from 1 to 5 stars.', 400, ['field' => 'rating']);
  $c = mb_substr(trim(str($b['comment'] ?? '')), 0, 1000);
  try { run('INSERT INTO reviews(booking_id,user_id,rating,comment,created_at) VALUES(?,?,?,?,?)', [$row['id'], $user['id'], $rt, $c, now()]); }
  catch (PDOException $e) { if ($e->getCode() === '23000') fail('You already reviewed this visit. Thank you!'); throw $e; }   // two clicks at once
  act($user['id'], 'Review submitted: ' . $row['service']);
  notify($user['id'], 'Thank you for your review!');
  portal_fresh($user);
}
/* public: visible reviews only, first name + last initial, no email or phone */
function api_public_reviews(): void {
  rate_limit('reviews', 120, 6e4, [], false);
  $rows = qa('SELECT r.rating,r.comment,r.created_at,b.service,COALESCE(u.full_name,b.name) AS who FROM reviews r JOIN bookings b ON b.id=r.booking_id LEFT JOIN users u ON u.id=r.user_id WHERE r.hidden=0 ORDER BY r.id DESC LIMIT 12');
  $a = q1('SELECT COUNT(*) AS n,AVG(rating) AS avg FROM reviews WHERE hidden=0');
  header('Cache-Control: public, max-age=60');
  out(['count' => (int)($a['n'] ?? 0), 'average' => $a && $a['n'] ? round((float)$a['avg'], 1) : 0, 'reviews' => array_map(function ($r) {
    $p = preg_split('/\s+/', trim((string)$r['who'])); $nm = ($p[0] ?? '') . (count($p) > 1 ? ' ' . mb_substr(end($p), 0, 1) . '.' : '');
    return ['name' => $nm ?: 'Guest', 'rating' => (int)$r['rating'], 'comment' => $r['comment'], 'service' => $r['service'], 'date' => substr((string)$r['created_at'], 0, 10)];
  }, $rows)]);
}

/* ======================= reschedule requests and reviews (admin side) ======================= */
function admin_decide_reschedule(string $rid, array $b): void {
  $r = ctype_digit($rid) ? q1('SELECT * FROM reschedule_requests WHERE id=?', [(int)$rid]) : null;
  if (!$r) fail('Request not found.', 404);
  if ($r['status'] !== 'PENDING') fail('This request was already answered.');
  $dec = strtoupper(str($b['decision'] ?? '')); $note = clean_text($b['note'] ?? '', 300);
  if (!in_array($dec, ['APPROVED', 'DECLINED'], true)) fail('Choose approve or decline.');
  $bk = q1('SELECT * FROM bookings WHERE id=?', [$r['booking_id']]);
  if (!$bk) fail('Booking not found.', 404);

  $admin = admin_actor();
  $adminName = admin_display_name();

  if ($dec === 'DECLINED') {
    run("UPDATE reschedule_requests SET status='DECLINED',admin_note=?,decided_by=?,decided_at=? WHERE id=?", [$note, $adminName, now(), $r['id']]);
    notify($bk['user_id'], 'Your reschedule request was not approved' . ($note !== '' ? ': ' . $note : '. Your original time stays.'));
    act($bk['user_id'], 'Reschedule declined: ' . $bk['service']);
    admin_log($admin, 'Reschedule declined', bk_ref($bk), $r['new_date'] . ' ' . $r['new_time'] . ($note ? " ($note)" : ''));
    admin_done();
  }
  if ($bk['archived'] || !in_array($bk['status'], ['PENDING', 'CONFIRMED'], true)) fail('This booking can no longer be moved. Decline the request instead.');
  if ($r['new_date'] < today()) fail('The requested date has already passed. Decline the request instead.');

  $oldRoom = (string)($bk['room_id'] ?? '');
  $newRoom = $oldRoom;
  guard_slot($r['new_date'], $r['new_time'], $bk['service'], $bk['duration'] !== '' ? (string)$bk['duration'] : null, (int)$bk['id'], false, function () use ($r, $bk, $note, $adminName, &$newRoom) {
    run('UPDATE bookings SET original_date=?,original_time=?,preferred_date=?,time=?,rescheduled_at=?,rescheduled_by=? WHERE id=?',
        [$bk['preferred_date'], $bk['time'], $r['new_date'], $r['new_time'], now(), $adminName, $bk['id']]);
    run("UPDATE reschedule_requests SET status='APPROVED',admin_note=?,decided_by=?,decided_at=? WHERE id=?",
        [$note, $adminName, now(), $r['id']]);

    move_booking_resources($bk, $r['new_date'], $r['new_time']);
    // the slot check above proved some compatible room is free at the new time: the booking keeps its own room when that
    // is free, otherwise move_booking_resources() released it and a free room is assigned here, inside the same lock
    ensure_booking_room(q1('SELECT * FROM bookings WHERE id=?', [$bk['id']]), $adminName);
    $newRoom = (string)(q1('SELECT room_id FROM bookings WHERE id=?', [$bk['id']])['room_id'] ?? '');
  }, null, 0, 'any');
  notify($bk['user_id'], 'Your reservation was moved to ' . $r['new_date'] . ' at ' . $r['new_time'] . '.' . ($newRoom !== '' && $newRoom !== $oldRoom && $oldRoom !== '' ? ' Your treatment room changed to ' . $newRoom . '.' : ''));
  act($bk['user_id'], 'Reschedule approved: ' . $bk['service']);
  admin_log($admin, 'Reschedule approved', bk_ref($bk), $bk['preferred_date'] . ' ' . $bk['time'] . ' -> ' . $r['new_date'] . ' ' . $r['new_time']);
  admin_done();
}
function admin_review_visibility(string $rid, array $b): void {
  $r = ctype_digit($rid) ? q1('SELECT * FROM reviews WHERE id=?', [(int)$rid]) : null;
  if (!$r) fail('Review not found.', 404);
  $h = !empty($b['hidden']) ? 1 : 0;
  run('UPDATE reviews SET hidden=? WHERE id=?', [$h, $r['id']]);
  admin_log(admin_actor(), $h ? 'Review hidden' : 'Review shown', 'REV-' . pad($r['id']), $r['rating'] . ' stars');
  admin_done();
}

/* ======================= admin dashboard ======================= */
function admin_snapshot(): array {
  auto_complete_bookings();
  $content = []; foreach (qa('SELECT content_key,json FROM content') as $r) $content[$r['content_key']] = jparse($r['json'], []);
  $therapistsByBooking = booking_therapists_by_booking();
  $shapeAdminBooking = fn($b) => shape_booking($b, $therapistsByBooking[(int)$b['id']] ?? []);
  $bksQuery = "SELECT b.*, t.full_name AS therapist_name, t.employee_code AS therapist_code, rm.room_name, pk.name AS package_name, pk.package_code 
               FROM bookings b 
               LEFT JOIN therapists t ON t.id = b.therapist_id 
               LEFT JOIN rooms rm ON rm.room_code = b.room_id
               LEFT JOIN packages pk ON pk.id = b.package_id";

  $allRooms = get_all_rooms();
  $roomsWithStatus = array_map(function($r) {
    $r['liveStatus'] = calculate_room_live_status((int)$r['id']);
    return $r;
  }, $allRooms);

  $activeRooms = array_filter($roomsWithStatus, fn($r) => $r['room_status'] !== 'INACTIVE');
  $activeTherapists = qa("SELECT * FROM therapists WHERE employment_status = 'ACTIVE'");

  $roomStats = [
    'totalRooms'         => count($allRooms),
    'activeRooms'        => count($activeRooms),
    'availableRooms'     => count(array_filter($activeRooms, fn($r) => $r['liveStatus'] === 'AVAILABLE')),
    'occupiedRooms'      => count(array_filter($activeRooms, fn($r) => $r['liveStatus'] === 'OCCUPIED')),
    'cleaningRooms'      => count(array_filter($activeRooms, fn($r) => $r['liveStatus'] === 'CLEANING')),
    'maintenanceRooms'   => count(array_filter($allRooms, fn($r) => $r['room_status'] === 'MAINTENANCE' || $r['liveStatus'] === 'MAINTENANCE')),
    'activeTherapists'   => count($activeTherapists),
    'unassignedBookings' => (int)q1("SELECT COUNT(*) AS c FROM bookings
      WHERE archived = 0 AND status IN ('PENDING','CONFIRMED','IN_PROGRESS')
        AND (room_id IS NULL OR room_id = '' OR IF(
          EXISTS(SELECT 1 FROM appointment_therapist_assignments h WHERE h.booking_id=bookings.id),
          (SELECT COUNT(*) FROM appointment_therapist_assignments a JOIN therapists t ON t.id=a.therapist_id
           WHERE a.booking_id=bookings.id AND a.status='ASSIGNED' AND t.employment_status='ACTIVE'),
          IF(therapist_id IS NULL, 0, 1)
        ) < GREATEST(1, guests))")['c']
  ];

  return ['admin' => [
    'bookings' => array_map($shapeAdminBooking, qa($bksQuery . ' WHERE b.archived=0 ORDER BY b.id DESC')),
    'archived' => array_map($shapeAdminBooking, qa($bksQuery . ' WHERE b.archived=1 ORDER BY b.id DESC')),
    'checks' => security_checks(), 'live' => prod(),
    'reschedules' => array_map(fn($r) => shape_resched($r) + ['booking' => bk_ref(['id' => $r['booking_id'], 'created_at' => $r['bcreated']]), 'customer' => $r['name'], 'service' => $r['service'], 'currentDate' => $r['cdate'], 'currentTime' => $r['ctime'], 'bookingStatus' => $r['bstatus'], 'decidedBy' => $r['decided_by'] ?? '', 'decidedAt' => $r['decided_at'] ? iso($r['decided_at']) : ''],
      qa('SELECT r.*,b.created_at AS bcreated,b.name,b.service,b.preferred_date AS cdate,b.time AS ctime,b.status AS bstatus FROM reschedule_requests r JOIN bookings b ON b.id=r.booking_id ORDER BY r.id DESC')),
    'reviews' => array_map(fn($r) => ['id' => (int)$r['id'], 'ref' => 'REV-' . pad($r['id']), 'booking' => bk_ref(['id' => $r['booking_id'], 'created_at' => $r['bcreated']]), 'customer' => $r['name'], 'service' => $r['service'], 'rating' => (int)$r['rating'], 'comment' => $r['comment'], 'hidden' => (bool)$r['hidden'], 'createdAt' => iso($r['created_at'])],
      qa('SELECT r.*,b.created_at AS bcreated,b.name,b.service FROM reviews r JOIN bookings b ON b.id=r.booking_id ORDER BY r.id DESC')),
    'customers' => array_map('shape_customer', qa('SELECT * FROM users ORDER BY id')),
    'txns' => array_map('shape_txn', qa(TXQ . ' ORDER BY t.id DESC')),
    'activity' => array_map(fn($a) => ['customerId' => cus_ref($a['user_id']), 'text' => $a['text'], 'at' => iso($a['created_at'])], qa('SELECT * FROM activity ORDER BY id DESC LIMIT 500')),
    'notifications' => array_map(fn($n) => ['id' => (int)$n['id'], 'customer' => $n['full_name'], 'text' => $n['text'], 'isRead' => (bool)$n['is_read'], 'at' => iso($n['created_at'])],
      qa('SELECT n.id,n.text,n.is_read,n.created_at,u.full_name FROM notifications n JOIN users u ON u.id=n.user_id ORDER BY n.id DESC')),
    'adminLog' => array_map(fn($l) => ['admin' => $l['admin_name'], 'action' => $l['action'], 'target' => $l['target'], 'detail' => $l['detail'], 'at' => iso($l['created_at'])], qa('SELECT * FROM admin_log ORDER BY id DESC LIMIT 500')),
    'content' => (object)$content,
    /* Phase 5.0 Room, Package & Therapist Data */
    'rooms' => $roomsWithStatus,
    'roomCategories' => get_room_categories(),
    'packages' => get_packages(),
    'therapists' => array_map(function($t) {
      $t['schedule'] = get_therapist_schedule((int)$t['id']);
      return $t;
    }, get_all_therapists()),
    /* Cleaning log: customer, service and service start come from the booking. Open tasks are always listed; finished
       ones for the last 60 days (capped at 500 rows) instead of a hard 100-row cut-off. */
    'cleanings' => array_map(function ($c) {
      $c['booking_ref'] = !empty($c['booking_id']) && !empty($c['bcreated']) ? bk_ref(['id' => $c['booking_id'], 'created_at' => $c['bcreated']]) : '';
      $c['cleaning_minutes'] = max(0, hm_to_min((string)$c['end_time']) - hm_to_min((string)$c['start_time']));
      $c['completed_at'] = !empty($c['completed_at']) ? iso($c['completed_at']) : null;
      unset($c['bcreated']);
      return $c;
    }, qa("SELECT c.*, r.room_code, r.room_name, b.name AS customer_name, b.service, b.time AS service_start, b.duration AS service_duration, b.status AS booking_status, b.created_at AS bcreated
           FROM room_cleaning c JOIN rooms r ON r.id = c.room_id LEFT JOIN bookings b ON b.id = c.booking_id
           WHERE c.cleaning_date >= ? OR c.status IN ('SCHEDULED','IN_PROGRESS')
           ORDER BY c.cleaning_date DESC, c.start_time DESC LIMIT 500", [gmdate('Y-m-d', time() - 60 * 86400)])),
    'cleaningStatuses' => cleaning_status_values(),
    'bufferMinutes' => buffer_minutes(),
    'roomAssignments' => qa("SELECT a.*, r.room_code, r.room_name, b.name AS customer_name, b.service FROM appointment_room_assignments a JOIN rooms r ON r.id = a.room_id JOIN bookings b ON b.id = a.booking_id WHERE a.status = 'ASSIGNED' ORDER BY a.assigned_date DESC, a.start_time DESC"),
    'therapistAssignments' => qa("SELECT a.*, t.full_name AS therapist_name, t.employee_code, b.name AS customer_name, b.service FROM appointment_therapist_assignments a JOIN therapists t ON t.id = a.therapist_id JOIN bookings b ON b.id = a.booking_id WHERE a.status = 'ASSIGNED' ORDER BY a.assigned_date DESC, a.start_time DESC"),
    'roomStats' => $roomStats,
    /* Phase 6.0 Payment Data */
    'paymentAnalytics' => get_payment_analytics(),
    'paymentSettings' => get_all_payment_settings()
  ]];
}
/* Contact details the admin has not entered yet: the public site still shows the sample defaults from js/data.js for these. */
function business_info_missing(): array {
  $have = [];
  try { foreach (jparse((q1("SELECT json FROM content WHERE content_key='content'")['json'] ?? '[]'), []) as $x) if (is_array($x) && trim((string)($x['text'] ?? '')) !== '') $have[(string)($x['section'] ?? '')] = true; } catch (Throwable $e) {}
  return array_values(array_filter(['Address', 'Phone', 'Email', 'Opening hours'], fn($s) => empty($have[$s])));
}
function security_checks(): array {
  $dbOk = !(cfg('DB_USER') === 'root' && (string)cfg('DB_PASS') === '');
  $rlDir = rate_limit_dir(); $writable = $rlDir !== null; $inData = $rlDir !== null && str_starts_with($rlDir, ROOT . '/data');
  return [
    ['id' => 'db', 'ok' => $dbOk, 'title' => 'Database login', 'fix' => $dbOk ? 'The site uses its own database user.' : 'The site connects as root with no password (the XAMPP default). Fine on your own computer. Before going online create a dedicated MySQL user with a strong password and put it in php/config.php.'],
    ['id' => 'prod', 'ok' => prod(), 'title' => 'Production mode', 'fix' => prod() ? 'On: Secure cookies, no debug mail log.' : 'Off (development). Set PRODUCTION to true in php/config.php on a live server.'],
    ['id' => 'https', 'ok' => is_https(), 'title' => 'HTTPS', 'fix' => is_https() ? 'This page is served over HTTPS.' : 'This page is not served over HTTPS. Use HTTPS on a live server.'],
    ['id' => 'smtp', 'ok' => mail_enabled(), 'title' => 'Email (SMTP)', 'fix' => mail_enabled() ? 'Email is configured: verification and password reset work.' : 'SMTP_URL is empty, so email verification is disabled and account registration does not send email. Configure SMTP to enable verification email.'],
    ['id' => 'tz', 'ok' => cfg('TIMEZONE') && cfg('TIMEZONE') !== 'UTC', 'title' => 'Time zone', 'fix' => (cfg('TIMEZONE') && cfg('TIMEZONE') !== 'UTC') ? 'Booking dates are checked in ' . cfg('TIMEZONE') . '.' : 'TIMEZONE is UTC. Set your local time zone in php/config.php so "today" is correct.'],
    ['id' => 'business', 'ok' => !business_info_missing(), 'title' => 'Business details', 'fix' => business_info_missing() ? 'These still show the built-in sample text: ' . implode(', ', business_info_missing()) . '. Enter the real values in Website > Content before showing the site to customers (the demo address, phone and the ".example" email are placeholders).' : 'Address, phone, email and opening hours were entered in the dashboard.'],
    ['id' => 'ratelimit', 'ok' => $writable, 'title' => 'Login protection', 'fix' => $writable ? ($inData ? 'Rate limiting is active (data/ratelimit is writable).' : 'Rate limiting is active, but data/ratelimit is NOT writable so a temporary folder is used. Make data/ writable.') : 'No rate-limit folder can be written: sign-in, registration and password reset are refused until data/ratelimit is writable (or RATE_LIMIT_FAIL_OPEN is set to true for a local demo).'],
  ];
}
function admin_done(array $extra = [], int $code = 200): void { out(['ok' => true] + admin_snapshot() + $extra, $code); }

function clean_booking(array $b): array {
  $d = [
    'name'      => clean_name($b['name'] ?? ''),
    'phone'     => trim(str($b['phone'] ?? '')),
    'email'     => strtolower(trim(str($b['email'] ?? ''))),
    'service'   => trim(str($b['service'] ?? '') !== '' ? str($b['service']) : str($b['serviceName'] ?? '')) ?: 'Not sure yet',
    'date'      => str($b['date'] ?? ''),
    'time'      => str($b['time'] ?? ''),
    'duration'  => trim(str($b['duration'] ?? '')),
    'guests'    => isset($b['guests']) && is_numeric($b['guests']) ? (int)$b['guests'] : 1,
    'amount'    => is_numeric($b['amount'] ?? null) ? (float)$b['amount'] : 0.0,
    'status'    => strtoupper(str($b['status'] ?? '') ?: 'PENDING'),
  ];
  $e = null;
  if ($d['name'] === '' || mb_strlen($d['name']) > 100) $e = ['name', 'Enter the customer name (100 characters max).'];
  elseif ($d['phone'] !== '' && !is_phone($d['phone'])) $e = ['phone', 'Phone number must contain 11 digits (09…) or 12 digits (639…).'];
  elseif ($d['phone'] !== '') $d['phone'] = format_phone($d['phone']);
  elseif ($d['email'] !== '' && (strlen($d['email']) > 254 || !preg_match('/^[^\s@]+@[^\s@]+$/D', $d['email']))) $e = ['email', 'Enter a valid email address.'];
  elseif (mb_strlen($d['service']) > 100) $e = ['service', 'Service name is too long.'];
  elseif ($d['date'] !== '' && !is_date($d['date'])) $e = ['date', 'Enter a valid date.'];
  elseif ($d['time'] !== '' && !is_time($d['time'])) $e = ['time', 'Enter a valid time.'];
  elseif ($d['duration'] !== '' && !preg_match('/^\d{1,4}$/D', $d['duration'])) $e = ['duration', 'Duration is a number of minutes.'];
  elseif ($d['guests'] < min_guests() || $d['guests'] > max_guests()) $e = ['guests', 'Guest count must be between ' . min_guests() . ' and ' . max_guests() . '.'];
  elseif (!($d['amount'] >= 0 && $d['amount'] <= 1e7)) $e = ['amount', 'Enter a valid amount.'];
  elseif (!in_array($d['status'], STATUSES, true)) $e = ['status', 'Choose a valid status.'];
  return [$d, $e];
}
/* Keeps the room, cleaning slot and therapist of a booking in step with a new date/time (reschedule approval AND admin edit).
   A resource that is no longer free at the new time is released instead of double-booked. Call inside the booking's transaction. */
function move_booking_resources(array $bk, string $newDate, string $newTime, ?string $service = null, $duration = null): void {
  $dur = service_minutes($service ?? $bk['service'], $duration ?? $bk['duration']) ?: 60;
  $endTime = appt_end_hm($newTime, $dur);
  $cleanEndTime = cleaning_end_hm($newTime, $dur);

  $roomAsgn = q1("SELECT * FROM appointment_room_assignments WHERE booking_id=? AND status='ASSIGNED'", [$bk['id']]);
  if ($roomAsgn) {
    $roomChk = is_room_available((int)$roomAsgn['room_id'], $newDate, $newTime, $dur, (int)$bk['id']);
    if ($roomChk['ok']) {
      run("UPDATE appointment_room_assignments SET assigned_date=?, start_time=?, end_time=?, cleaning_end_time=? WHERE id=?", [$newDate, $newTime, $endTime, $cleanEndTime, $roomAsgn['id']]);
      run("UPDATE room_cleaning SET cleaning_date=?, start_time=?, end_time=? WHERE booking_id=? AND status IN ('SCHEDULED','IN_PROGRESS')", [$newDate, $endTime, $cleanEndTime, $bk['id']]);
    } else {
      run("UPDATE appointment_room_assignments SET status='RELEASED' WHERE id=?", [$roomAsgn['id']]);
      run("DELETE FROM room_cleaning WHERE booking_id=? AND status IN ('SCHEDULED','IN_PROGRESS')", [$bk['id']]);
      run("UPDATE bookings SET room_id=NULL WHERE id=?", [$bk['id']]);
    }
  }
  $thAsgns = qa("SELECT * FROM appointment_therapist_assignments WHERE booking_id=? AND status='ASSIGNED' ORDER BY id", [$bk['id']]);
  if ($thAsgns) {
    $keptTherapistIds = [];
    foreach ($thAsgns as $thAsgn) {
      $thChk = is_therapist_available((int)$thAsgn['therapist_id'], $newDate, $newTime, $dur, $service ?? $bk['service'], (int)$bk['id']);
      if ($thChk['ok']) {
        run("UPDATE appointment_therapist_assignments SET assigned_date=?, start_time=?, end_time=? WHERE id=?", [$newDate, $newTime, $endTime, $thAsgn['id']]);
        $keptTherapistIds[] = (int)$thAsgn['therapist_id'];
      } else {
        run("UPDATE appointment_therapist_assignments SET status='RELEASED' WHERE id=?", [$thAsgn['id']]);
      }
    }
    run('UPDATE bookings SET therapist_id=? WHERE id=?', [$keptTherapistIds[0] ?? null, $bk['id']]);
  }
}

/* Reminders: one in-app notification per upcoming booking (next $hours hours, Manila time) for customers who keep the
   "bookingReminders" preference on. A booking is reminded once (the reference is looked up in the customer's notifications). */
function send_booking_reminders(int $hours = 24): array {
  $now = time(); $limit = $now + $hours * 3600; $sent = 0; $skipped = 0;
  $rows = qa("SELECT b.*, u.prefs FROM bookings b JOIN users u ON u.id = b.user_id WHERE b.status IN ('PENDING','CONFIRMED') AND b.archived = 0 AND b.preferred_date BETWEEN ? AND ?",
             [gmdate('Y-m-d', $now - 86400), gmdate('Y-m-d', $limit + 86400)]);
  foreach ($rows as $r) {
    $ts = appt_ts($r['preferred_date'], $r['time']);
    if ($ts < $now || $ts > $limit) continue;
    $prefs = array_merge(PREFS, jparse($r['prefs'], []));
    $ref = bk_ref($r);
    if (empty($prefs['bookingReminders']) || q1('SELECT id FROM notifications WHERE user_id=? AND text LIKE ?', [$r['user_id'], 'Reminder:%' . $ref . '%'])) { $skipped++; continue; }
    notify((int)$r['user_id'], 'Reminder: ' . $r['service'] . ' on ' . $r['preferred_date'] . ' at ' . substr($r['time'], 0, 5) . ' (' . $ref . '). See you at Bella Vista!');
    $sent++;
  }
  return ['sent' => $sent, 'skipped' => $skipped, 'hours' => $hours];
}

function admin_save_booking(array $b): void {
  [$d, $e] = clean_booking($b); if ($e) fail($e[1], 400, ['field' => $e[0]]);
  $holds = in_array($d['status'], BLOCKING_STATUSES, true) && $d['date'] !== '' && $d['time'] !== '';   // only bookings that hold a slot are checked
  $admin = admin_actor();
  $adminName = admin_display_name();

  if (!empty($b['id'])) {
    $id = parse_ref($b['id'], 'BK'); $old = $id ? q1('SELECT * FROM bookings WHERE id=?', [$id]) : null;
    if (!$old) fail('Booking not found.', 404);
    $dur = $d['duration'] !== '' ? $d['duration'] : ($d['service'] === $old['service'] ? (string)$old['duration'] : (string)service_minutes($d['service']));

    // Status transition validation
    if ($d['status'] !== $old['status']) {
      $stErr = validate_status_transition($old['status'], $d['status'], true, $d['date'], $d['time'], $old['payment_status'] ?? null, $old['therapist_id'] ?? null, $id, (int)$d['guests']);
      if ($stErr) fail($stErr, 400);
    }

    $write = function () use ($d, $dur, $id, $old, $adminName, $holds) {
      run('UPDATE bookings SET name=?,phone=?,email=?,service=?,preferred_date=?,time=?,duration=?,guests=?,amount=? WHERE id=?',
          [$d['name'], $d['phone'], $d['email'], $d['service'], $d['date'], $d['time'], $dur, $d['guests'], $d['amount'], $id]);
      if ($d['date'] !== '' && $d['time'] !== '' && ($d['date'] !== $old['preferred_date'] || $d['time'] !== $old['time'] || (string)$dur !== (string)$old['duration'] || $d['service'] !== $old['service'])) {
        move_booking_resources($old, $d['date'], $d['time'], $d['service'], $dur);   // room, cleaning slot and therapist follow the new time
      }
      if ((int)$d['guests'] < (int)($old['guests'] ?? 1)) {
        $hasAssignmentHistory = q1('SELECT id FROM appointment_therapist_assignments WHERE booking_id=? LIMIT 1', [$id]);
        if ($hasAssignmentHistory) {
          $assignments = qa("SELECT id,therapist_id FROM appointment_therapist_assignments WHERE booking_id=? AND status='ASSIGNED' ORDER BY id", [$id]);
          foreach (array_slice($assignments, (int)$d['guests']) as $assignment) {
            run("UPDATE appointment_therapist_assignments SET status='RELEASED' WHERE id=?", [$assignment['id']]);
          }
          run('UPDATE bookings SET therapist_id=? WHERE id=?', [$assignments[0]['therapist_id'] ?? null, $id]);
        }
      }
      if ($d['status'] !== $old['status']) {
        set_status($id, $d['status'], $d['status'] === 'CANCELLED' ? 'Admin status update' : '', $adminName);
        admin_log(admin_actor(), 'Booking status changed', bk_ref($old), $old['status'] . ' -> ' . $d['status']);
      } else sync_txn(q1('SELECT * FROM bookings WHERE id=?', [$id]));
      // a booking that holds a slot must hold a room too (reopened, or never had one); the slot check ran in this same lock
      if ($holds && !$old['archived']) ensure_booking_room(q1('SELECT * FROM bookings WHERE id=?', [$id]), $adminName);
    };
    // The slot (and its room) is re-checked only when something that affects it changed, so renaming a customer or
    // fixing a phone number is never blocked by an unrelated room problem.
    $slotChanged = $d['date'] !== $old['preferred_date'] || $d['time'] !== $old['time'] || (string)$dur !== (string)$old['duration']
      || $d['service'] !== $old['service'] || (int)$d['guests'] !== (int)$old['guests']
      || !in_array($old['status'], BLOCKING_STATUSES, true);
    if ($holds && !$old['archived'] && $slotChanged) guard_slot($d['date'], $d['time'], $d['service'], $dur, $id, false, $write, null, (int)$d['guests']); else $write();
    $new = ['name' => $d['name'], 'phone' => $d['phone'], 'email' => $d['email'], 'service' => $d['service'], 'preferred_date' => $d['date'], 'time' => $d['time'], 'duration' => $dur, 'guests' => $d['guests'], 'amount' => (float)$d['amount']];
    $diff = []; foreach ($new as $k => $v) if ((string)($k === 'amount' ? (float)$old[$k] : $old[$k]) !== (string)$v) $diff[] = $k === 'preferred_date' ? 'date' : $k;
    if ($diff) admin_log(admin_actor(), 'Booking edited', bk_ref($old), 'Changed: ' . implode(', ', $diff));
    admin_done();
  }
  if ($d['date'] === '') fail('Choose the booking date.', 400, ['field' => 'date']);
  if ($d['time'] === '') fail('Choose the booking time.', 400, ['field' => 'time']);
  $dur = $d['duration'] !== '' ? $d['duration'] : (string)service_minutes($d['service']);
  $u = $d['email'] !== '' ? q1('SELECT id FROM users WHERE email=?', [$d['email']]) : null;
  $reqRoom = trim(str($b['roomCode'] ?? $b['room'] ?? ''));   // optional: an admin may pick the room, otherwise one is chosen
  $adminName = admin_display_name();
  $write = function () use ($d, $dur, $u, $holds, $reqRoom, $adminName) {
    run('INSERT INTO bookings(user_id,name,email,service,preferred_date,time,duration,guests,amount,phone,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [$u ? $u['id'] : null, $d['name'], $d['email'], $d['service'], $d['date'], $d['time'], $dur, $d['guests'], $d['amount'], $d['phone'], $d['status'], now(), now()]);
    $row = q1('SELECT * FROM bookings WHERE id=?', [last_id()]);
    // same rule as an online booking: a booking that holds a slot gets a free, suitable room (and its cleaning record)
    if ($holds) { ensure_booking_room($row, $adminName, $reqRoom === '' ? 'auto' : $reqRoom); $row = q1('SELECT * FROM bookings WHERE id=?', [$row['id']]); }
    return $row;
  };
  $nb = $holds ? guard_slot($d['date'], $d['time'], $d['service'], $dur, null, false, $write, null, (int)$d['guests'], $reqRoom) : $write();
  booking_created($nb);
  admin_log(admin_actor(), 'Booking created', bk_ref($nb), $d['service'] . ' for ' . $d['name'] . ' (' . $d['guests'] . ' guests, ' . $dur . ' min)');
  admin_done([], 201);
}
function admin_booking_status(string $ref, array $b): void {
  $id = parse_ref($ref, 'BK'); $s = strtoupper(str($b['status'] ?? ''));
  if (!$id) fail('Booking not found.', 404);
  $lock = $s === 'CANCELLED' ? booking_lock($id) : null;
  $old = $id ? q1('SELECT * FROM bookings WHERE id=?', [$id]) : null;
  if (!$old) fail('Booking not found.', 404);
  if (!in_array($s, STATUSES, true)) fail('Choose a valid status.');

  // Validate status transition
  $stErr = validate_status_transition($old['status'], $s, true, $old['preferred_date'], $old['time'], $old['payment_status'] ?? null, $old['therapist_id'] ?? null, $id, (int)($old['guests'] ?? 1));
  if ($stErr) fail($stErr, 400);

  $admin = admin_actor();
  $adminName = admin_display_name();
  $reason = clean_text($b['reason'] ?? '', 200);

  $lateCancelOverride = null;
  if ($s === 'CANCELLED') {
    $pol = validate_24h_policy($old['preferred_date'], $old['time']);
    if (!$pol['ok']) $lateCancelOverride = $pol['diff_hours'];
  }

  $reopens = in_array($s, BLOCKING_STATUSES, true) && !in_array($old['status'], BLOCKING_STATUSES, true) && !$old['archived'] && $old['preferred_date'] !== '' && $old['time'] !== '';
  $refund = null;
  if ($s === 'CANCELLED') {
    $refund = tx(function () use ($id, $reason, $adminName) {
      set_status($id, 'CANCELLED', $reason, $adminName, true);
      $summary = calculate_booking_payment_summary($id);
      if ($summary['netPaid'] <= 0) return null;
      $origTxn = q1("SELECT payment_method FROM transactions WHERE booking_id = ? AND status = 'PAID' AND transaction_type IN ('DOWNPAYMENT', 'BALANCE_PAYMENT', 'FULL_PAYMENT') ORDER BY id DESC LIMIT 1", [$id]);
      return process_demo_refund($id, (float)$summary['netPaid'], 'Admin cancellation refund' . ($reason ? ': ' . $reason : ''), $adminName, $origTxn['payment_method'] ?? 'GCASH_DEMO');
    });
  } elseif ($reopens) {
    guard_slot($old['preferred_date'], $old['time'], $old['service'], (string)$old['duration'], $id, false, function () use ($id, $s, $reason, $adminName) {
      set_status($id, $s, $reason, $adminName);
      // cancelling released the room: a reopened booking gets a free room again (the slot check above proved one exists)
      ensure_booking_room(q1('SELECT * FROM bookings WHERE id=?', [$id]), $adminName);
    });
  } else {
    set_status($id, $s, $reason, $adminName);
  }
  if ($lateCancelOverride !== null) {
    admin_log($admin, 'Late cancellation override', bk_ref($old), "Admin override within 24h notice cutoff ($lateCancelOverride hours remaining). Reason: " . ($reason ?: 'None stated'));
  }
  admin_log($admin, 'Booking status changed', bk_ref($old), $old['status'] . ' -> ' . $s . ($reason ? " ($reason)" : ''));
  admin_done($refund ? ['refund' => $refund] : []);
}
/* "Delete" in the admin screen ARCHIVES the booking: it leaves the working list but the booking, its payment record and history are kept. */
function admin_delete_booking(string $ref): void {
  $id = parse_ref($ref, 'BK'); $row = $id ? q1('SELECT * FROM bookings WHERE id=?', [$id]) : null;
  if ($row) {
    if (!empty($_GET['permanent']) && (int)$row['archived'] === 1) {
      run('DELETE FROM appointment_room_assignments WHERE booking_id=?', [$id]);
      run('DELETE FROM appointment_therapist_assignments WHERE booking_id=?', [$id]);
      run('DELETE FROM room_cleaning WHERE booking_id=?', [$id]);
      run('DELETE FROM reschedule_requests WHERE booking_id=?', [$id]);
      run('DELETE FROM bookings WHERE id=?', [$id]);
      admin_log(admin_actor(), 'Booking permanently deleted', bk_ref($row), $row['service']);
    } else {
      run('UPDATE bookings SET archived=1 WHERE id=?', [$id]);
      admin_log(admin_actor(), 'Booking archived', bk_ref($row), $row['service']);
    }
  }
  admin_done();
}
function admin_restore_booking(string $ref): void {
  $id = parse_ref($ref, 'BK'); $row = $id ? q1('SELECT * FROM bookings WHERE id=? AND archived=1', [$id]) : null;
  if (!$row) fail('Archived booking not found.', 404);
  $back = function () use ($id, $row) {
    run('UPDATE bookings SET archived=0 WHERE id=?', [$id]);
    if (in_array($row['status'], BLOCKING_STATUSES, true) && $row['preferred_date'] !== '' && $row['time'] !== '') ensure_booking_room(q1('SELECT * FROM bookings WHERE id=?', [$id]), admin_display_name());
  };
  if (in_array($row['status'], BLOCKING_STATUSES, true) && $row['preferred_date'] !== '' && $row['time'] !== '') guard_slot($row['preferred_date'], $row['time'], $row['service'], (string)$row['duration'], $id, false, $back); else $back();
  admin_log(admin_actor(), 'Booking restored', bk_ref($row), $row['service']);
  admin_done();
}
function admin_set_active(string $ref, array $b): void {   // deactivate / reactivate a customer instead of deleting them
  $id = parse_ref($ref, 'CUS'); $u = $id ? q1('SELECT * FROM users WHERE id=?', [$id]) : null;
  if (!$u) fail('Customer not found.', 404);
  if ($u['role'] === 'ADMIN') fail('Admin accounts cannot be deactivated here.', 400);
  $on = !empty($b['active']) ? 1 : 0;
  run('UPDATE users SET active=? WHERE id=?', [$on, $id]);
  if (!$on) run('DELETE FROM sessions WHERE user_id=?', [$id]);
  admin_log(admin_actor(), $on ? 'Customer reactivated' : 'Customer deactivated', cus_ref($id), $u['email']);
  admin_done();
}
function admin_put_content(string $key, array $b): void {
  $items = $b['items'] ?? null;
  if (!in_array($key, CONTENT_KEYS, true)) fail('Unknown section.', 404);
  $bad = !is_array($items) || !is_list_arr($items) || count($items) > 500;
  if (!$bad) foreach ($items as $x) {
    if (!is_array($x) || ($x !== [] && is_list_arr($x))) { $bad = true; break; }
    foreach ($x as $v) if (!is_string($v) || mb_strlen($v) > 4000) { $bad = true; break 2; }
  }
  if ($bad) fail('Invalid content.');
  if ($e = content_check($key, $items)) fail($e);
  $items = array_map(fn($x) => $x === [] ? new stdClass : $x, $items);
  run('INSERT INTO content(content_key,json) VALUES(?,?) ON DUPLICATE KEY UPDATE json=VALUES(json)', [$key, json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
  admin_log(admin_actor(), 'Content saved', $key, count($items) . ' items');
  admin_done();
}

/* First run: the Services, Wellness, Accommodations, FAQs, Team and Website Content lists start with what the public site already shows, so they can be edited
   in the dashboard. The "already seeded" flag lives in the database (content row "seeded.<key>"), not in one browser: it is claimed with
   INSERT IGNORE on the primary key, so it happens once per site even if two admins open the dashboard at the same moment, and
   removing the items later sticks. If the list already has items, nothing is added and the flag is only recorded. */
function admin_seed_defaults(): void {
  $S = fn($n, $c, $d, $du, $pr) => ['id' => 'seed-' . trim(preg_replace('/\W+/', '-', strtolower($n)), '-'), 'name' => $n, 'category' => $c, 'desc' => $d, 'durations' => $du, 'prices' => $pr, 'active' => 'Yes'];
  $W = fn($n, $d) => ['id' => 'seed-' . trim(preg_replace('/\W+/', '-', strtolower($n)), '-'), 'name' => $n, 'category' => 'Wellness', 'desc' => $d];
  $slug = fn($s) => trim(preg_replace('/\W+/', '-', strtolower($s)), '-');
  $Q = fn($q, $a) => ['id' => 'seed-faq-' . $slug($q), 'q' => $q, 'a' => $a];
  $A = fn($n, $d) => ['id' => 'seed-' . $slug($n), 'name' => $n, 'category' => '', 'desc' => $d];
  $B = fn($sec, $t) => ['id' => 'seed-' . $slug($sec), 'section' => $sec, 'text' => $t];
  $sets = [
    'team' => starter_team(),
    'services' => [
      $S('Body Massage', 'Massage', 'Restorative full-body Swedish and Shiatsu therapy relieving deep muscle tension and restoring vitality.', '60, 90', '800, 1100'),
      $S('Foot Massage', 'Massage', 'Targeted reflexology and soothing botanical foot soak to alleviate soreness and stimulate circulation.', '30, 45', '450, 600'),
      $S('Body Scrub', 'Body rituals', 'Gentle mineral sea salt and botanical exfoliation that polishes skin to a soft, radiant glow.', '45, 60', '800, 1000'),
      $S('Facial Treatment', 'Facial & beauty', 'Deep pore cleansing, nourishing herbal steam, and hydrating serum infusion for glowing skin.', '45, 60', '700, 900'),
      $S('Hair and Scalp Treatment', 'Hair & scalp', 'Revitalizing warm herbal oil therapy and pressure-point scalp massage to ease stress and nourish roots.', '30, 45', '500, 700'),
      $S('Other Spa Treatments', 'Wellness', 'Customized aromatherapy wraps, hydrothermal relaxation, and signature wellness rituals.', '', ''),
    ],
    // saved newest-first (the admin list order); the public page shows wellness oldest-first
    'wellness' => [
      $W('Signature Wellness Rituals', 'Unhurried, hands-on rituals that bring together warmth, scent and touch to leave you lighter, rested and refreshed.'),
      $W('Hydrothermal Relaxation', 'Warm, soothing hydrothermal relaxation that melts away tension and calms the mind in a quiet, private setting.'),
      $W('Aromatherapy Wraps', 'Customized aromatherapy wraps with calming botanical scents to ease stress and restore balance.'),
    ],
    'faqs' => [
      $Q('What treatments do you offer?', 'Our services include Body Massage, Foot Massage, Body Scrub, Facial Treatment, Hair and Scalp Treatment, Other Spa Treatments. Visit the Services page for details on each treatment.'),
      $Q('Do you offer accommodations?', 'Yes. You can choose from Executive Room, Junior Suite, Premier Suite. Visit the Accommodations page to learn more.'),
      $Q('Where are you located?', '123 Bella Vista Drive, Tagaytay City, Cavite 4120, Philippines'),
      $Q('What are your operating hours?', 'Daily, 1:00 PM - 9:00 PM'),
      $Q('How can I book an appointment?', 'Send an inquiry with the appointment form on the Contact page or call +63 917 123 4567, or email hello@bellavistaoasis.example. The spa will reply to confirm availability.'),
    ],
    'rooms' => [
      $A('Executive Room', 'Private room for 1 guest, with en-suite shower, ambient lighting and a therapeutic massage bed.'),
      $A('Junior Suite', 'Couples suite for 2 guests, with dual massage beds, an aromatic steam shower and a relaxation lounge.'),
      $A('Premier Suite', 'Our VIP group lounge, for family or friends visiting together. Comfortable for 4 guests, and up to 6 with an additional guest fee.'),
    ],
    'content' => [
      $B('Brand statement', 'A peaceful sanctuary for holistic wellness and deep relaxation, welcoming guests since 2021.'),
      $B('Address', '123 Bella Vista Drive, Tagaytay City, Cavite 4120, Philippines'),
      $B('Phone', '+63 917 123 4567'),
      $B('Email', 'hello@bellavistaoasis.example'),
      $B('Opening hours', 'Daily, 1:00 PM - 9:00 PM'),
    ],
  ];
  $added = [];
  foreach ($sets as $key => $items) {
    if (run('INSERT IGNORE INTO content(content_key,json) VALUES(?, ?)', ['seeded.' . $key, '{"on":1}'])->rowCount() === 0) continue;   // already done on this site
    $row = q1('SELECT json FROM content WHERE content_key=?', [$key]);
    if ($row && jparse($row['json'], []) !== []) continue;   // admin already has items: just keep the flag
    run('INSERT INTO content(content_key,json) VALUES(?,?) ON DUPLICATE KEY UPDATE json=VALUES(json)', [$key, json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
    admin_log(admin_actor(), 'Content seeded', $key, count($items) . ' items');
    $added[] = $key;
  }
  admin_done(['seeded' => $added]);
}

function admin_team_photo(array $b): void {   // saves a team member photo into assets/images/team/ and returns its path
  $d = $b['data'] ?? '';
  if (!is_string($d) || !preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#', $d, $m)) fail('Choose a JPG, PNG or WebP image.');
  $bin = base64_decode($m[2], true);
  $info = $bin === false ? false : @getimagesizefromstring($bin);
  if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true) || $info[0] < 20 || $info[1] < 20 || $info[0] > 2000 || $info[1] > 2000) fail('That file is not a valid image.');
  $ext = $info[2] === IMAGETYPE_PNG ? 'png' : ($info[2] === IMAGETYPE_WEBP ? 'webp' : 'jpg');
  $dir = dirname(__DIR__) . '/assets/images/team';
  if (!is_dir($dir) && !@mkdir($dir, 0755, true)) fail('The photo folder could not be created. Check folder permissions.', 500);
  $name = 'member-' . bin2hex(random_bytes(6)) . '.' . $ext;
  if (@file_put_contents($dir . '/' . $name, $bin) === false) fail('The photo could not be saved. Check folder permissions.', 500);
  admin_log(admin_actor(), 'Team photo uploaded', $name, '');
  out(['ok' => true, 'path' => 'assets/images/team/' . $name]);
}
