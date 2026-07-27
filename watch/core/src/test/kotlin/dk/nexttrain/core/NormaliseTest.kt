package dk.nexttrain.core

import java.time.Duration
import java.time.LocalDateTime
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Ported from `mobile/services/rejseplanen/__tests__/api.test.ts`.
 * Where behaviour deliberately differs from the TypeScript, the test says so.
 */
class ParseHafasDateTimeTest {

    @Test
    fun `parses a HAFAS local date and time in Copenhagen`() {
        val parsed = parseHafasDateTime("2026-07-22", "14:05:30")
        val expected = LocalDateTime.of(2026, 7, 22, 14, 5, 30).atZone(COPENHAGEN).toInstant()
        assertEquals(expected, parsed)
    }

    @Test
    fun `accepts HH mm without seconds`() {
        assertEquals(
            parseHafasDateTime("2026-07-22", "14:05:00"),
            parseHafasDateTime("2026-07-22", "14:05"),
        )
    }

    @Test
    fun `returns null for non-numeric input`() {
        // The TypeScript returns an Invalid Date here and lets normaliseDeparture
        // guard the resulting NaN. Null is the Kotlin equivalent, and the row is
        // dropped rather than rendered broken.
        assertNull(parseHafasDateTime("not-a-date", "14:05:00"))
        assertNull(parseHafasDateTime("2026-07-22", "nonsense"))
    }

    @Test
    fun `returns null for an impossible calendar date`() {
        assertNull(parseHafasDateTime("2026-02-30", "10:00:00"))
    }

    @Test
    fun `handles hour overflow past midnight`() {
        // HAFAS expresses "01:10 the night after this service day" as 25:10.
        // LocalTime.parse would throw; JS Date normalises it for free.
        val overflow = parseHafasDateTime("2026-07-22", "25:10:00")
        val nextDay = LocalDateTime.of(2026, 7, 23, 1, 10).atZone(COPENHAGEN).toInstant()
        assertEquals(nextDay, overflow)
    }

    @Test
    fun `hour overflow adds elapsed time across a DST spring-forward`() {
        // 2026-03-29 is the European spring-forward. Start of day 00:00 CET plus
        // 25 hours of *elapsed* time lands at 02:00 CEST on the 30th, not 01:00.
        val parsed = parseHafasDateTime("2026-03-29", "25:00:00")!!
        val startOfDay =
            LocalDateTime.of(2026, 3, 29, 0, 0).atZone(COPENHAGEN).toInstant()
        assertEquals(Duration.ofHours(25), Duration.between(startOfDay, parsed))
    }

    @Test
    fun `respects a non-default zone`() {
        val utc = parseHafasDateTime("2026-07-22", "14:00:00", ZoneId.of("UTC"))
        val cph = parseHafasDateTime("2026-07-22", "14:00:00", COPENHAGEN)
        // Copenhagen is UTC+2 in July, so the same wall clock is 2h earlier as an instant.
        assertEquals(Duration.ofHours(2), Duration.between(cph, utc))
    }
}

class NormaliseDepartureTest {

    @Test
    fun `uses the scheduled time and zero delay when there is no realtime data`() {
        val n = makeDeparture().normalise(0)!!
        assertEquals(n.scheduled, n.whenAt)
        assertEquals(0, n.delayMinutes)
        assertTrue(!n.cancelled)
    }

    @Test
    fun `computes a positive delay from rtDate and rtTime`() {
        val n = makeDeparture(inMinutes = 0, delayMinutes = 5).normalise(0)!!
        assertEquals(5, n.delayMinutes)
        assertEquals(FROZEN_NOW.plusMinutes(5).toInstant(), n.whenAt)
    }

    @Test
    fun `computes a negative delay for an early departure`() {
        assertEquals(-3, makeDeparture(delayMinutes = -3).normalise(0)!!.delayMinutes)
    }

    @Test
    fun `computes the delay across midnight using the realtime date`() {
        // Scheduled 23:55, running 15 minutes late into the next day.
        val n = makeDeparture(inMinutes = 9 * 60 + 25, delayMinutes = 15).normalise(0)!!
        val scheduledLocal = n.scheduled.atZone(COPENHAGEN)
        assertEquals(23, scheduledLocal.hour)
        assertEquals(55, scheduledLocal.minute)
        assertEquals(27, n.whenAt.atZone(COPENHAGEN).dayOfMonth)
        assertEquals(15, n.delayMinutes)
    }

    @Test
    fun `ignores realtime when only one of the two fields is present`() {
        val half = makeDeparture(delayMinutes = 5).copy(rtTime = null)
        val n = half.normalise(0)!!
        assertEquals(n.scheduled, n.whenAt)
        assertEquals(0, n.delayMinutes)
    }

    @Test
    fun `returns null when the scheduled date is malformed`() {
        // The TypeScript keeps the row with a zeroed delay; a watch is better off
        // without it than showing an unreadable time.
        assertNull(makeDeparture(delayMinutes = 5, date = "garbage").normalise(0))
    }

    @Test
    fun `prefers the realtime track over the scheduled one`() {
        assertEquals("5", makeDeparture(track = "3", rtTrack = "5").normalise(0)!!.track)
        assertEquals("3", makeDeparture(track = "3").normalise(0)!!.track)
    }

    @Test
    fun `defaults a missing direction to an empty string`() {
        val n = makeDeparture(direction = null, cancelled = true).normalise(0)!!
        assertTrue(n.cancelled)
        assertEquals("", n.direction)
    }

    @Test
    fun `includes the index in the key so identical departures stay distinct`() {
        val departure = makeDeparture()
        assertNotEquals(departure.normalise(0)!!.key, departure.normalise(1)!!.key)
    }
}

class NormalisedBoardTest {

    @Test
    fun `sorts by effective departure time, not scheduled time`() {
        // Scheduled 10 min out but 8 min late, vs scheduled 12 min out and on
        // time: the punctual one actually leaves first.
        val board = listOf(
            makeDeparture(inMinutes = 10, delayMinutes = 8, name = "Late train"),
            makeDeparture(inMinutes = 12, name = "Punctual bus"),
        )
        assertEquals(listOf("Punctual bus", "Late train"), board.normalised().map { it.name })
    }

    @Test
    fun `drops unparseable rows instead of failing the whole board`() {
        val board = listOf(
            makeDeparture(name = "Good"),
            makeDeparture(name = "Broken", date = "garbage"),
        )
        assertEquals(listOf("Good"), board.normalised().map { it.name })
    }

    @Test
    fun `returns empty for an empty board`() {
        assertEquals(emptyList(), emptyList<Departure>().normalised())
    }
}
