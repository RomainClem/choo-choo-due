package dk.nexttrain.core

import java.time.LocalDateTime
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

/**
 * Kotlin mirror of `mobile/services/rejseplanen/__fixtures__/`.
 *
 * The duplication is deliberate and unavoidable: the originals are TypeScript
 * modules, not JSON files, so there is no honest way to share them across the
 * language boundary without a codegen step this project does not need. The
 * source of truth is still the TypeScript — when it changes, change this too.
 * `.github/workflows/contract.yml` catches *API* drift for both clients at once;
 * nothing but discipline catches drift between the two implementations.
 *
 * As in the original, departure times are always expressed relative to a frozen
 * clock. Never hardcode a timestamp: absolute dates rot into the past and turn
 * "3′" into "now".
 */

/** The instant all fixtures treat as "now" — 2026-07-26T14:30 in Copenhagen. */
val FROZEN_NOW: ZonedDateTime =
    LocalDateTime.of(2026, 7, 26, 14, 30, 0).atZone(COPENHAGEN)

private val DATE = DateTimeFormatter.ofPattern("yyyy-MM-dd")
private val TIME = DateTimeFormatter.ofPattern("HH:mm:ss")

fun hafasDate(t: ZonedDateTime): String = t.format(DATE)

fun hafasTime(t: ZonedDateTime): String = t.format(TIME)

/**
 * Build one departure relative to the frozen clock.
 *
 * Prefer [inMinutes] / [delayMinutes] over raw [date] / [time] — that is what
 * keeps fixtures from rotting. Raw fields still win when given, so tests can
 * inject malformed input on purpose. A null [delayMinutes] models a departure
 * with **no realtime data at all**, a distinct and commonly mishandled case.
 */
fun makeDeparture(
    inMinutes: Long = 3,
    delayMinutes: Long? = null,
    name: String = "Re 4250",
    direction: String? = "København H",
    track: String? = "1",
    rtTrack: String? = null,
    cancelled: Boolean = false,
    now: ZonedDateTime = FROZEN_NOW,
    date: String? = null,
    time: String? = null,
): Departure {
    val scheduled = now.plusMinutes(inMinutes)
    val realtime = delayMinutes?.let { scheduled.plusMinutes(it) }
    return Departure(
        name = name,
        direction = direction,
        date = date ?: hafasDate(scheduled),
        time = time ?: hafasTime(scheduled),
        rtDate = realtime?.let { hafasDate(it) },
        rtTime = realtime?.let { hafasTime(it) },
        track = track,
        rtTrack = rtTrack,
        cancelled = cancelled,
    )
}
