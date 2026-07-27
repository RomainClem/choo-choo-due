package dk.nexttrain.core

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * Effective-time normalisation. A port of `parseDateTime` / `normaliseDeparture`
 * in `mobile/services/rejseplanen/api.ts`.
 */

/**
 * HAFAS times are Danish local times with no zone attached.
 *
 * The TypeScript builds a *device-local* Date, which is correct on a phone in
 * Denmark and wrong on a watch that has travelled. Pinning the zone here and
 * comparing against `Instant.now()` is timezone-independent — a deliberate
 * divergence from the original, and the more correct one.
 */
val COPENHAGEN: ZoneId = ZoneId.of("Europe/Copenhagen")

/**
 * Parse HAFAS "YYYY-MM-DD" + "HH:MM[:SS]" into an instant, or null if either is
 * malformed.
 *
 * Hours can be >= 24: HAFAS expresses "01:10 on the night after this service
 * day" as `25:10:00`. JavaScript's Date constructor normalises that overflow for
 * free, which is why the TypeScript survives it without trying; `LocalTime.parse`
 * would throw. Adding the hours as a duration to start-of-day handles it, and
 * because `ZonedDateTime.plusHours` adds *elapsed* time it also stays correct
 * across a DST transition. Do not "simplify" this to
 * `LocalDateTime.plusHours(...).atZone(...)`.
 *
 * Returning null rather than an Invalid Date is the other divergence: the phone
 * renders a broken row, the watch drops it (see [normalised]). On a 1.4" screen
 * a row reading "NaN" is worse than one fewer row.
 */
fun parseHafasDateTime(date: String, time: String, zone: ZoneId = COPENHAGEN): Instant? {
    val d = date.split("-").mapNotNull(String::toIntOrNull)
    val t = time.split(":").mapNotNull(String::toIntOrNull)
    if (d.size != 3 || t.isEmpty()) return null

    val day = runCatching { LocalDate.of(d[0], d[1], d[2]) }.getOrNull() ?: return null
    return day.atStartOfDay(zone)
        .plusHours(t[0].toLong())
        .plusMinutes(t.getOrElse(1) { 0 }.toLong())
        .plusSeconds(t.getOrElse(2) { 0 }.toLong())
        .toInstant()
}

/** App-facing departure with the effective time already resolved. */
data class NormalisedDeparture(
    val key: String,
    val name: String,
    val direction: String,
    /** Effective departure — realtime when available, else scheduled. */
    val whenAt: Instant,
    val scheduled: Instant,
    /** Delay in whole minutes (effective − scheduled); 0 when on time. */
    val delayMinutes: Int,
    val track: String?,
    val cancelled: Boolean,
)

/**
 * Normalise one departure, or null if its scheduled date/time is unparseable.
 *
 * [index] is part of the key so that two otherwise identical departures stay
 * distinct as list items — same reason the TypeScript includes it.
 */
fun Departure.normalise(index: Int, zone: ZoneId = COPENHAGEN): NormalisedDeparture? {
    val scheduled = parseHafasDateTime(date, time, zone) ?: return null

    // Realtime needs *both* fields; one alone is not a usable timestamp.
    val realtime =
        if (rtDate != null && rtTime != null) parseHafasDateTime(rtDate, rtTime, zone) else null
    val effective = realtime ?: scheduled

    return NormalisedDeparture(
        key = "$name-$date-$time-$index",
        name = name,
        direction = direction ?: "",
        whenAt = effective,
        scheduled = scheduled,
        delayMinutes = Duration.between(scheduled, effective).toMinutes().toInt(),
        // Realtime platform wins; a changed platform is exactly what you need on a watch.
        track = rtTrack ?: track,
        cancelled = cancelled,
    )
}

/** Normalise a whole board, dropping unparseable rows and sorting by effective time. */
fun List<Departure>.normalised(zone: ZoneId = COPENHAGEN): List<NormalisedDeparture> =
    mapIndexedNotNull { index, departure -> departure.normalise(index, zone) }
        .sortedBy { it.whenAt }
