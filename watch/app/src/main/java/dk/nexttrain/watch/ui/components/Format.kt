package dk.nexttrain.watch.ui.components

import dk.nexttrain.core.COPENHAGEN
import java.time.Duration
import java.time.Instant
import java.time.format.DateTimeFormatter

private val CLOCK = DateTimeFormatter.ofPattern("HH:mm").withZone(COPENHAGEN)

/**
 * The countdown is the whole point of the screen, so it gets the shortest
 * possible rendering: "now", "7′", or a wall-clock time once it is far enough
 * out that counting down stops being useful.
 */
fun countdownLabel(now: Instant, whenAt: Instant, nowText: String): String {
    val minutes = Duration.between(now, whenAt).toMinutes()
    return when {
        minutes <= 0L -> nowText
        minutes < 60L -> "$minutes′"
        else -> CLOCK.format(whenAt)
    }
}

/** "+2" / "−1", or null when running to time. Minus sign, not hyphen. */
fun delayLabel(delayMinutes: Int): String? = when {
    delayMinutes > 0 -> "+$delayMinutes"
    delayMinutes < 0 -> "−${-delayMinutes}"
    else -> null
}
