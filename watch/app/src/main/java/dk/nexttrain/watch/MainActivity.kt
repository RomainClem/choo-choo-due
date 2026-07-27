package dk.nexttrain.watch

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import dk.nexttrain.watch.ui.theme.NextTrainTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val container = (application as NextTrainApplication).container
        setContent {
            NextTrainTheme {
                NextTrainApp(container)
            }
        }
    }
}
