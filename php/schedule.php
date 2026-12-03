<?php
/* Bella Vista Oasis Spa - opening hours, time slots, cleaning buffer,
   service duration management, and double-booking protection.
   Phase 4.1: 1:00 PM - 9:00 PM operating hours, 30-min cleaning buffer,
   both treatment and cleaning must finish before 9:00 PM closing. */

const BLOCKING_STATUSES = ['PENDING', 'CONFIRMED', 'IN_PROGRESS'];   // COMPLETED releases the resource once its treatment + cleaning period has ended

function hm_to_min(string $t): int { return (int)substr($t, 0, 2) * 60 + (int)substr($t, 3, 2); }
function min_to_hm(int $m): string { return sprintf('%02d:%02d', intdiv($m, 60), $m % 60); }
function fmt12(int $m): string { $h = intdiv($m, 60); return (($h % 12) ?: 12) . ':' . sprintf('%02d', $m % 60) . ' ' . ($h < 12 ? 'AM' : 'PM'); }

function cfg_int(string $k, int $def, int $min, int $max): int { $v = cfg($k); return is_int($v) || (is_string($v) && ctype_digit($v)) ? max($min, min($max, (int)$v)) : $def; }
function slot_step(): int { return cfg_int('SLOT_STEP', 30, 5, 240); }          // start times are offered every N minutes
function min_notice(): int { return cfg_int('MIN_NOTICE_MINUTES', 60, 0, 1440); }
function window_days(): int { return cfg_int('BOOKING_WINDOW_DAYS', 90, 1, 730); }
function buffer_minutes(): int { return cfg_int('BUFFER_MINUTES', 30, 0, 180); }
/* Actual end of the occupied interval: treatment + cleaning.
   IMPORTANT: do not round this value to the next :00/:30 slot. Slot increments
   only control which START TIMES are offered. Cleaning itself may end at :15,
   :45, etc. Example: 1:00 + 45 min treatment + 30 min cleaning = 2:15. */
function occ_end(int $start, int $len): int { return $start + $len + buffer_minutes(); }
/* The ONLY places that turn a start time + treatment length into "treatment ends" and "cleaning ends" (HH:MM).
   Every stored assignment / cleaning row and every API field uses these, so the arithmetic cannot drift. */
function appt_end_hm(string $time, int $len): string { return min_to_hm(hm_to_min($time) + $len); }
function cleaning_end_hm(string $time, int $len): string { return min_to_hm(occ_end(hm_to_min($time), $len)); }
function min_guests(): int { return cfg_int('MIN_GUESTS', 1, 1, 50); }
function max_guests(): int { return cfg_int('MAX_GUESTS', 6, 1, 50); }

/* [open, close] in minutes after midnight, or null when the spa is closed that day */
function spa_hours(string $date): ?array {
  if (in_array($date, (array)cfg('CLOSED_DATES'), true)) return null;
  $dow = (int)(new DateTime($date, new DateTimeZone('Asia/Manila')))->format('N');   // 1 = Monday ... 7 = Sunday
  if (in_array($dow, array_map('intval', (array)cfg('CLOSED_WEEKDAYS')), true)) return null;
  $o = is_time((string)cfg('OPEN_TIME')) ? hm_to_min((string)cfg('OPEN_TIME')) : 13 * 60; // 1:00 PM default
  $c = is_time((string)cfg('CLOSE_TIME')) ? hm_to_min((string)cfg('CLOSE_TIME')) : 21 * 60; // 9:00 PM default
  return $c > $o ? [$o, $c] : null;
}

/* ---- Service configuration: ONE authoritative source for "which services can be booked, for how long, at what price" ----
   1. php/config.php SERVICE_DURATIONS holds the built-in services.
   2. The admin dashboard (Website > Services) can add a service or change a built-in one by filling "Durations", "Prices" and
      "Available for booking" (stored in the content table). Admin values win over the built-in ones.
   The server, the availability list, the price and the booking form all read this one function. */
function parse_service_options(string $durations, string $prices): ?array {   // "60, 90" + "800, 1,100" -> [options, prices] or null when invalid
  $d = preg_split('/[\s,;]+/', trim($durations), -1, PREG_SPLIT_NO_EMPTY);
  // Prices: items are separated by spaces, ";" or ",". A well-formed group with a comma inside ("1,100", "12,500") is read as
  // a thousands separator when that gives one price per duration; otherwise every comma separates prices. So
  // "60, 90" + "800, 1,100" and "60, 90" + "800,900" both work, and "60" + "1,100" is 1100.
  $clean = trim(str_replace(['₱', 'PHP', 'php'], '', $prices));
  $split = function (bool $thousands) use ($clean): array {
    $out = [];
    foreach (preg_split('/[\s;]+/', $clean, -1, PREG_SPLIT_NO_EMPTY) as $chunk) {
      if ($thousands && preg_match('/^\d{1,3}(,\d{3})+(\.\d+)?$/D', $chunk)) { $out[] = str_replace(',', '', $chunk); continue; }
      foreach (explode(',', $chunk) as $part) if ($part !== '') $out[] = $part;
    }
    return $out;
  };
  $p = $split(true);
  if ($d && count($p) !== count($d)) $p = $split(false);
  if (!$d || count($d) > 6 || count($d) !== count($p)) return null;
  $opts = []; $pr = [];
  foreach ($d as $i => $m) {
    if (!ctype_digit($m) || (int)$m < 15 || (int)$m > 480 || isset($pr[(int)$m])) return null;
    if (!is_numeric($p[$i]) || (float)$p[$i] <= 0 || (float)$p[$i] > 100000) return null;
    $opts[] = (int)$m; $pr[(int)$m] = round((float)$p[$i], 2);
  }
  return [$opts, $pr];
}
function service_admin_overrides(bool $refresh = false): array {   // name => ['options'=>[..], 'prices'=>[min=>price], 'active'=>bool]
  static $cache = null; if ($cache !== null && !$refresh) return $cache;
  $cache = [];
  try {
    $r = q1('SELECT json FROM content WHERE content_key=?', ['services']);
    foreach (jparse($r['json'] ?? '[]', []) as $x) {
      if (!is_array($x) || !is_string($x['name'] ?? null) || trim($x['name']) === '') continue;
      $o = ['active' => strtolower(trim((string)($x['active'] ?? 'yes'))) !== 'no'];
      $po = parse_service_options((string)($x['durations'] ?? ''), (string)($x['prices'] ?? ''));
      if ($po) { $o['options'] = $po[0]; $o['prices'] = $po[1]; }
      $cache[trim($x['name'])] = $o;
    }
  } catch (Throwable $e) { /* content table unavailable: built-in services only */ }
  return $cache;
}
function service_is_active(string $service): bool { return service_admin_overrides()[$service]['active'] ?? true; }
function service_duration_config(string $service): ?array {
  $durations = cfg('SERVICE_DURATIONS');
  $conf = is_array($durations) ? ($durations[$service] ?? null) : null;
  $ov = service_admin_overrides()[$service] ?? null;
  if ($ov && !empty($ov['options'])) {
    $o = $ov['options'];
    $conf = ['min' => min($o), 'max' => max($o), 'options' => $o, 'prices' => $ov['prices'], 'default' => $o[0], 'source' => 'admin'];
  }
  return $conf;
}

/* Validate service and selected duration.
   Rejects services without management duration config (e.g. 'Other Spa Treatments', 'Not sure yet').
   Returns ['ok' => true, 'minutes' => int] or ['ok' => false, 'error' => string, 'code' => string]. */
function validate_service_duration(string $service, $duration, bool $requireDuration = true): array {
  if (!service_is_active($service)) {
    return ['ok' => false, 'error' => "$service is not available for booking right now.", 'code' => 'inactive_service', 'field' => 'interest'];
  }
  $conf = service_duration_config($service);
  if (!$conf) {
    return [
      'ok' => false,
      'error' => "The selected service ('$service') requires management duration configuration before booking. Please contact the spa directly.",
      'code' => 'unconfigured_service',
      'field' => 'interest'
    ];
  }

  if ($duration === null || $duration === '') {
    if ($requireDuration) {
      return [
        'ok' => false,
        'error' => "Please select a duration for $service.",
        'code' => 'duration_required',
        'field' => 'duration'
      ];
    }
    return ['ok' => true, 'minutes' => (int)($conf['default'] ?? $conf['min'])];
  }

  if (!is_numeric($duration)) {
    return [
      'ok' => false,
      'error' => "Please choose a valid duration for $service.",
      'code' => 'invalid_duration',
      'field' => 'duration'
    ];
  }

  $durInt = (int)$duration;
  // Only the listed options are bookable. A range is accepted only when a service has no list AND is explicitly marked 'continuous'.
  $allowedOptions = array_map('intval', (array)($conf['options'] ?? []));
  $continuous = !$allowedOptions && !empty($conf['continuous']);
  $okDur = $continuous ? ($durInt >= $conf['min'] && $durInt <= $conf['max']) : in_array($durInt, $allowedOptions, true);
  if (!ctype_digit(trim((string)$duration)) || !$okDur) {
    $optsStr = implode(', ', $allowedOptions ?: [$conf['min'] . '-' . $conf['max']]);
    return [
      'ok' => false,
      'error' => "Invalid duration for $service (" . trim((string)$duration) . " min). Choose one of: {$optsStr} minutes.",
      'code' => 'invalid_duration',
      'field' => 'duration'
    ];
  }

  return ['ok' => true, 'minutes' => $durInt];
}

/* how long a treatment lasts in minutes */
function service_minutes(string $service, ?string $duration = null): int {
  $v = validate_service_duration($service, $duration, false);
  if ($v['ok']) return $v['minutes'];
  if ($duration !== null && preg_match('/^\d{1,4}$/D', (string)$duration) && (int)$duration >= 15 && (int)$duration <= 480) {
    return (int)$duration;
  }
  return 0; // Unconfigured
}

/* Guest count validation helper */
function validate_guests($guests): array {
  if ($guests === null || $guests === '' || !is_numeric($guests)) {
    return ['ok' => false, 'error' => 'Please enter a valid guest count (1 to 6).', 'code' => 'invalid_guests', 'field' => 'guests'];
  }
  $n = (int)$guests;
  if ($n < min_guests() || $n > max_guests()) {
    return ['ok' => false, 'error' => 'Guest count must be between ' . min_guests() . ' and ' . max_guests() . ' guests.', 'code' => 'invalid_guests', 'field' => 'guests'];
  }
  return ['ok' => true, 'guests' => $n];
}

/**
 * Calculates official service rate based on service, duration, and guest count.
 * Rates from Complete Revised Project Documentation v2.2 (Section 2, Page 2):
 * - Body Massage: 60m => ₱800, 90m => ₱1,100
 * - Foot Massage: 30m => ₱450, 45m => ₱600
 * - Body Scrub: 45m => ₱800, 60m => ₱1,000
 * - Facial Treatment: 45m => ₱700, 60m => ₱900
 * - Hair and Scalp Treatment: 30m => ₱500, 45m => ₱700
 */
function get_service_price(string $service, int $durationMinutes, int $guests = 1): float {
  $conf = service_duration_config($service);
  if (!$conf || empty($conf['prices']) || !isset($conf['prices'][$durationMinutes])) return 0.0;   // no price configured: the caller must refuse
  return round((float)$conf['prices'][$durationMinutes] * max(1, $guests), 2);
}

function local_now_minutes(): int {
  $n = new DateTime('now', new DateTimeZone(cfg('TIMEZONE') ?: 'Asia/Manila'));
  return (int)$n->format('G') * 60 + (int)$n->format('i');
}

function days_from_today(string $date): int {
  $tz = new DateTimeZone(cfg('TIMEZONE') ?: 'Asia/Manila');
  $t = new DateTime(today(), $tz);
  $d = new DateTime($date, $tz);
  return (int)$t->diff($d)->format('%r%a');
}

/* Customer-level scheduling intervals (treatment time only, no cleaning).
   Room-level conflicts, including cleaning, are checked against appointment_room_assignments/rooms.
   These intervals are retained only for preventing the same customer from
   holding two overlapping treatments. */
function day_intervals(string $date, ?int $excludeId = null): array {
  $sql = "SELECT id, user_id, service, time, duration FROM bookings WHERE preferred_date=? AND archived=0 AND time<>'' AND status IN ('PENDING','CONFIRMED','IN_PROGRESS')";
  $args = [$date];
  if ($excludeId) {
    $sql .= ' AND id<>?';
    $args[] = $excludeId;
  }
  return array_map(function ($r) {
    $s = hm_to_min($r['time']);
    $dur = service_minutes($r['service'], $r['duration']) ?: 60;
    return [
      'id'   => (int)$r['id'],
      'uid'  => $r['user_id'] ? (int)$r['user_id'] : null,
      'svc'  => $r['service'],
      'dur'  => $dur,
      's'    => $s,
      'e'    => $s + $dur,   // treatment end only: cleaning belongs to the ROOM, so the same customer may start their next treatment right after this one
    ];
  }, qa($sql, $args));
}

/* Returns null when the slot is fine, otherwise [message, field, code].
   Enforces:
   1. Operating hours: 1:00 PM to 9:00 PM (13:00 to 21:00).
   2. Strict closing-time rule: Treatment AND the cleaning buffer must finish before closing time.
   3. Service duration validation: must be configured and valid.
   4. Double-booking protection: includes cleaning buffer in peak capacity calculations.
   5. Customer conflict prevention (Audit F2): same customer cannot hold overlapping appointments.
   6. Open bookings cap (Audit F3): max active bookings per customer. */
function slot_error(string $date, string $time, string $service, ?string $duration, ?int $excludeId, bool $customer, ?array $iv = null, ?int $userId = null, int $guests = 0, ?string $roomCode = null, ?array $roomCtx = null): ?array {
  $h = spa_hours($date);
  if (!$h) return ['The spa is closed on that date. Please choose another day.', 'date', 'closed'];

  // Validate service duration
  $vd = validate_service_duration($service, $duration, $customer);
  if (!$vd['ok']) {
    return [$vd['error'], $vd['field'], $vd['code']];
  }
  $len = $vd['minutes'];
  $buf = buffer_minutes();

  $s = hm_to_min($time);
  $occ_end = occ_end($s, $len);

  // Strict closing-time and operating-hours check:
  // Both treatment and cleaning must finish by closing time (9:00 PM / $h[1])
  if ($s < $h[0] || $occ_end > $h[1]) {
    $last = $h[1] - $len - $buf; $last = $h[0] + (int)floor(max(0, $last - $h[0]) / slot_step()) * slot_step();
    if ($s < $h[0]) {
      return ['Appointments start at ' . fmt12($h[0]) . '. Please choose a time during operating hours (' . fmt12($h[0]) . ' to ' . fmt12($h[1]) . ').', 'time', 'outside_hours'];
    }
    return [
      'Appointments run from ' . fmt12($h[0]) . ' to ' . fmt12($h[1]) . '. Both treatment (' . $len . ' min) and mandatory ' . $buf . '-min cleaning must finish by ' . fmt12($h[1]) . ($last >= $h[0] ? ', so the latest start is ' . fmt12($last) . '.' : '. This treatment is too long for the remaining hours.'),
      'time',
      'outside_hours'
    ];
  }

  if ($customer) {
    if (($s - $h[0]) % slot_step() !== 0) return ['Please choose one of the listed start times.', 'time', 'bad_slot'];
    if ($date === today() && $s < local_now_minutes() + min_notice()) return ['That time has passed or is too soon. Please choose a later time.', 'time', 'too_soon'];
    if (days_from_today($date) > window_days()) return ['We take online bookings up to ' . window_days() . ' days ahead. Please choose an earlier date.', 'date', 'too_far'];

    // Audit F3: check open bookings cap for this customer
    if ($userId && !$excludeId) {   // moving an existing booking does not add one, so the cap must not block a reschedule
      $maxOpen = cfg_int('MAX_OPEN_BOOKINGS_PER_CUSTOMER', 5, 1, 50);
      static $openCache = [];   // one lookup per customer per request (the availability endpoint checks ~14 slots in a row)
      $ck = $userId . '|' . today();
      $openCount = $openCache[$ck] ??= (int)q1("SELECT COUNT(*) AS c FROM bookings WHERE user_id=? AND archived=0 AND status IN ('PENDING','CONFIRMED','IN_PROGRESS') AND preferred_date >= ?", [$userId, today()])['c'];
      if ($openCount >= $maxOpen) {
        return ["You have reached the maximum limit of $maxOpen active appointments. Please wait until your existing appointments are completed before booking again.", 'general', 'too_many_open'];
      }
    }
  }

  $iv ??= day_intervals($date, $excludeId);

  // Audit F2: check that the same customer has no overlapping active booking
  if ($userId) {
    foreach ($iv as $x) {
      if (!empty($x['uid']) && (int)$x['uid'] === (int)$userId) {
        if (max($x['s'], $s) < min($x['e'], $s + $len)) {
          return ['You already have another appointment scheduled during this time. Please select a different time.', 'time', 'customer_conflict'];
        }
      }
    }
  }

  /*
   * Resource availability is ROOM-SPECIFIC.
   * Do not use a global spa capacity counter here: one occupied room must not
   * make every other room unavailable. The authoritative room conflict check
   * lives in rooms.php and evaluates treatment + cleaning as one real interval.
   *
   * Customers and admins follow the SAME room rule:
   *  - a specific room is validated when one was chosen (or, for an admin edit, the room the booking already holds);
   *  - otherwise a slot is valid when at least one compatible room is free.
   * The 4th element of the returned error is a short reason (booked, cleaning, maintenance, no_compatible_room)
   * that api_availability() shows to the customer.
   */
  $requested = trim((string)($roomCode ?? ''));
  if ($excludeId && $guests <= 0) {                      // an existing booking: use its real guest count
    $cur = q1('SELECT guests FROM bookings WHERE id=?', [$excludeId]);
    if ($cur) $guests = (int)$cur['guests'];
  }
  $guestCount = max(min_guests(), min(max_guests(), $guests));
  $anyRoom = strtolower($requested) === 'any';           // reschedule: the booking may move to ANY compatible free room
  if ($anyRoom) $requested = '';
  if (!$customer && $excludeId && !$anyRoom && ($requested === '' || strtolower($requested) === 'auto')) {
    // admin move/edit/reopen: the booking keeps its room, so that room must be free at the new time
    $held = q1("SELECT r.room_code FROM appointment_room_assignments a JOIN rooms r ON r.id = a.room_id WHERE a.booking_id = ? AND a.status = 'ASSIGNED'", [$excludeId]);
    if ($held) $requested = (string)$held['room_code'];
  }

  if ($requested !== '' && strtolower($requested) !== 'auto') {
    if ($roomCtx !== null) $room = ctype_digit($requested) ? ($roomCtx['rooms'][(int)$requested] ?? null) : ($roomCtx['byCode'][strtoupper($requested)] ?? null);
    else $room = ctype_digit($requested) ? get_room_by_id((int)$requested) : get_room_by_code(strtoupper($requested));
    if (!$room) {
      return ['The selected treatment room could not be found.', 'time', 'room_not_found', 'no_compatible_room'];
    }
    if ($guestCount < (int)$room['min_guests'] || $guestCount > (int)$room['max_capacity']) {
      return ['The selected room does not fit this number of guests.', 'time', 'room_capacity', 'no_compatible_room'];
    }
    $chk = is_room_available((int)$room['id'], $date, $time, $len, $excludeId, $roomCtx);
    if (!$chk['ok']) {
      // customers never see another appointment's room code or times
      $msg = $customer ? 'The selected room is not free at this time, including its cleaning period.' : ($chk['error'] ?? 'The selected room is unavailable for this time.');
      return [$msg, 'time', 'room_occupied', room_block_reason($chk, $s)];
    }
  } else {
    $compatible = 0;
    $reasons = [];
    $free = false;
    foreach ($roomCtx['active'] ?? get_all_rooms(true) as $r) {
      if ($guestCount < (int)$r['min_guests'] || $guestCount > (int)$r['max_capacity']) continue;
      $compatible++;
      $chk = is_room_available((int)$r['id'], $date, $time, $len, $excludeId, $roomCtx);
      if ($chk['ok']) { $free = true; break; }
      $reasons[] = room_block_reason($chk, $s);
    }
    if (!$free) {
      if ($compatible === 0) {
        return ['No treatment room fits this number of guests.', 'time', 'room_capacity', 'no_compatible_room'];
      }
      $why = 'booked';                                    // every compatible room is cleaning / in maintenance -> say so
      foreach (['cleaning', 'maintenance'] as $only) if (count(array_unique($reasons)) === 1 && $reasons[0] === $only) $why = $only;
      return ['No compatible treatment room is available for this time, including the required cleaning period.', 'time', 'room_occupied', $why];
    }
  }

  return null;
}

function slot_fail(array $e): never {
  fail($e[0], $e[2] === 'slot_taken' || $e[2] === 'customer_conflict' ? 409 : 400, ['field' => $e[1], 'code' => $e[2]]);
}

/* Two requests for the same slot arriving at the same moment must not both pass the check:
   one MySQL lock per calendar day makes "check, then save" a single step. */
function with_day_lock(string $date, callable $fn) {
  $name = 'bv_day_' . $date;
  $row = q1('SELECT GET_LOCK(?, 8) AS l', [$name]);
  if (!$row || (int)$row['l'] !== 1) fail('The booking system is busy. Please try again in a moment.', 503);
  try {
    return $fn();
  } finally {
    try { q1('SELECT RELEASE_LOCK(?) AS r', [$name]); } catch (Throwable $e) {}
  }
}

/* check the slot, and only if it is free run $then (the INSERT / UPDATE) inside the same lock */
function guard_slot(string $date, string $time, string $service, ?string $duration, ?int $excludeId, bool $customer, callable $then, ?int $userId = null, int $guests = 0, ?string $roomCode = null) {
  return with_day_lock($date, function () use ($date, $time, $service, $duration, $excludeId, $customer, $then, $userId, $guests, $roomCode) {
    $e = slot_error($date, $time, $service, $duration, $excludeId, $customer, null, $userId, $guests, $roomCode);
    if ($e) slot_fail($e);
    return tx($then);      // booking, room, cleaning and payment rows are saved together or not at all
  });
}

/* Customer-safe explanation for an unavailable start time, from a slot_error() result. Never exposes room codes or
   other customers' booking times. Reasons: booked, cleaning, maintenance, no_compatible_room, your_booking,
   too_soon, too_far, outside_hours, closed, limit, unavailable. */
function slot_reason_info(array $err): array {
  $code = (string)($err[2] ?? '');
  $reason = match ($code) {
    'room_occupied' => (string)($err[3] ?? 'booked'),
    'room_capacity', 'room_not_found' => 'no_compatible_room',
    'customer_conflict' => 'your_booking',
    'closed' => 'closed',
    'outside_hours' => 'outside_hours',
    'too_soon' => 'too_soon',
    'too_far' => 'too_far',
    'too_many_open' => 'limit',
    default => 'unavailable',
  };
  $info = [
    'booked'             => ['Booked', 'This time is taken, or the treatment would run into another appointment.'],
    'cleaning'           => ['Cleaning', 'The room is being cleaned after a previous appointment.'],
    'maintenance'        => ['Maintenance', 'The room is under maintenance at this time.'],
    'no_compatible_room' => ['No fitting room', 'No treatment room fits your number of guests.'],
    'your_booking'       => ['Your booking', 'You already have another appointment during this time.'],
    'too_soon'           => ['Too soon', 'That time has passed or is too soon to book online.'],
    'too_far'            => ['Too far ahead', 'This date is beyond the online booking window.'],
    'outside_hours'      => ['Outside hours', 'Treatment and cleaning must finish before closing time.'],
    'closed'             => ['Closed', 'The spa is closed on this date.'],
    'limit'              => ['Limit reached', 'You have reached the maximum number of active appointments.'],
    'unavailable'        => ['Unavailable', 'This time cannot be booked.'],
  ][$reason];
  return ['reason' => $reason, 'label' => $info[0], 'message' => $info[1]];
}

/* public: which start times are free for a date, service, and duration */
function api_availability(): void {
  rate_limit('avail', 240, 6e4, [], false);
  $date = str($_GET['date'] ?? '');
  $service = trim(str($_GET['service'] ?? ''));
  $duration = trim(str($_GET['duration'] ?? ''));
  $guests = max(min_guests(), min(max_guests(), (int)($_GET['guests'] ?? 1)));
  $roomCode = trim(str($_GET['room'] ?? ''));

  if (!is_date($date) || $date < today()) fail('Choose a date from today onward.', 400, ['field' => 'date']);
  if (days_from_today($date) > window_days()) fail('We take online bookings up to ' . window_days() . ' days ahead.', 400, ['field' => 'date']);

  if ($service === '' || $service === 'Not sure yet') {
    fail('Please choose a valid treatment service to view available times.', 400, ['field' => 'interest', 'code' => 'service_required']);
  }

  $vd = validate_service_duration($service, $duration !== '' ? $duration : null, false);
  if (!$vd['ok']) {
    fail($vd['error'], 400, ['field' => $vd['field'], 'code' => $vd['code']]);
  }
  $len = $vd['minutes'];
  $buf = buffer_minutes();

  $h = spa_hours($date);
  if (!$h) out(['date' => $date, 'open' => false, 'slots' => []]);

  $own = null;
  $uid = null;
  $ex = str($_GET['exclude'] ?? '');
  if (($u = current_user())) {
    $uid = (int)$u['id'];
    if ($ex !== '') {
      $xid = parse_ref($ex, 'BK');
      if ($xid && q1('SELECT 1 AS x FROM bookings WHERE id=? AND user_id=?', [$xid, $uid])) $own = $xid;
    }
  }

  $iv = day_intervals($date, $own);
  $roomCtx = room_day_context($date);   // 4 queries for the whole day instead of 3-4 per room per slot
  $slots = [];

  // Strictly offer only slots where treatment AND cleaning finish before closing (h[1])
  for ($s = $h[0]; occ_end($s, $len) <= $h[1]; $s += slot_step()) {
    $t = min_to_hm($s);
    $err = slot_error($date, $t, $service, (string)$len, $own, true, $iv, $uid, $guests, $roomCode, $roomCtx);
    $slot = ['time' => $t, 'free' => ($err === null)];
    if ($err !== null) $slot += slot_reason_info($err);   // reason + label + message: why the start time cannot be chosen
    $slots[] = $slot;
  }

  out([
    'date'    => $date,
    'open'    => true,
    'opens'   => min_to_hm($h[0]),
    'closes'  => min_to_hm($h[1]),
    'minutes' => $len,
    'buffer'  => $buf,
    'guests'  => $guests,
    'room'    => $roomCode,
    'price'   => get_service_price($service, $len, 1),
    'slots'   => $slots
  ]);
}

