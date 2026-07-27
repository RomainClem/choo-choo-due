package dk.nexttrain.watch.ui.theme

import androidx.compose.runtime.Composable
import androidx.wear.compose.material3.MaterialTheme

/**
 * Wear Material 3 defaults, unmodified.
 *
 * Watch faces and system surfaces are dark; the stock scheme already matches
 * them, and a bespoke palette would only make the app look foreign.
 */
@Composable
fun NextTrainTheme(content: @Composable () -> Unit) {
    MaterialTheme(content = content)
}
