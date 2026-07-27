package dk.nexttrain.watch.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import dk.nexttrain.core.NormalisedDeparture
import java.time.Instant

/**
 * One departure, sized for a 1.4" round screen.
 *
 * Two lines and a trailing countdown is the ceiling here — only about three
 * rows are legible at once, and the first and last are curved away. Danish
 * destination names are long, so the direction is ellipsised rather than
 * wrapped; a third line would push the countdown off the readable area.
 */
@Composable
fun DepartureRow(
    departure: NormalisedDeparture,
    now: Instant,
    nowText: String,
    modifier: Modifier = Modifier,
) {
    val strikethrough = if (departure.cancelled) TextDecoration.LineThrough else null
    val emphasis =
        if (departure.cancelled) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface

    Row(
        modifier = modifier.fillMaxWidth().padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = departure.name,
                style = MaterialTheme.typography.titleSmall,
                color = emphasis,
                textDecoration = strikethrough,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = departure.direction,
                style = MaterialTheme.typography.bodyExtraSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            // Track only when known. A realtime platform change is exactly the
            // thing you want to catch while walking into the station.
            departure.track?.let { track ->
                Text(
                    text = "Spor $track",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                )
            }
        }

        Column(horizontalAlignment = Alignment.End) {
            Text(
                text = countdownLabel(now, departure.whenAt, nowText),
                style = MaterialTheme.typography.numeralSmall,
                fontWeight = FontWeight.Bold,
                color = emphasis,
                textDecoration = strikethrough,
                textAlign = TextAlign.End,
                maxLines = 1,
            )
            delayLabel(departure.delayMinutes)?.let { delay ->
                Text(
                    text = delay,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.error,
                    maxLines = 1,
                )
            }
        }
    }
}
