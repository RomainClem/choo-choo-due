package dk.nexttrain.watch.ui.picker

import android.app.RemoteInput
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ListHeader
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.wear.input.RemoteInputIntentHelper
import dk.nexttrain.core.RejseplanenApi
import dk.nexttrain.watch.R
import dk.nexttrain.watch.data.FavouriteStopStore
import dk.nexttrain.watch.ui.components.ErrorItem
import dk.nexttrain.watch.ui.components.LoadingItem
import dk.nexttrain.watch.ui.components.MessageItem

private const val QUERY_KEY = "station_query"

@Composable
fun StationPickerScreen(
    api: RejseplanenApi,
    favourites: FavouriteStopStore,
    onPicked: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val viewModel: StationPickerViewModel =
        viewModel(
            factory = viewModelFactory { initializer { StationPickerViewModel(api, favourites) } },
        )

    val state by viewModel.state.collectAsStateWithLifecycle()
    val listState = rememberScalingLazyListState()
    val inputLabel = stringResource(R.string.search_hint)
    val retryText = stringResource(R.string.retry)

    // Text entry hands off to the system input surface, which offers keyboard,
    // voice and handwriting in one chooser. A Compose TextField on a 1.4" round
    // screen is unusable, and a voice-only prompt fails in a quiet office.
    val launcher =
        rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val query =
                RemoteInput.getResultsFromIntent(result.data)
                    ?.getCharSequence(QUERY_KEY)
                    ?.toString()
                    .orEmpty()
            if (query.isNotBlank()) viewModel.search(query)
        }

    fun promptForQuery() {
        val intent =
            RemoteInputIntentHelper.putRemoteInputsExtra(
                RemoteInputIntentHelper.createActionRemoteInputIntent(),
                listOf(RemoteInput.Builder(QUERY_KEY).setLabel(inputLabel).build()),
            )
        launcher.launch(intent)
    }

    ScreenScaffold(
        scrollState = listState,
        modifier = modifier,
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 32.dp),
    ) { contentPadding ->
        ScalingLazyColumn(
            modifier = Modifier.fillMaxSize(),
            state = listState,
            contentPadding = contentPadding,
        ) {
            item { ListHeader { Text(stringResource(R.string.search_station)) } }

            item {
                Button(onClick = ::promptForQuery, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.search_hint))
                }
            }

            when (val current = state) {
                is PickerUiState.Idle -> Unit

                is PickerUiState.Searching -> item { LoadingItem() }

                is PickerUiState.Failed ->
                    item {
                        ErrorItem(
                            message = current.message,
                            retryLabel = retryText,
                            onRetry = ::promptForQuery,
                        )
                    }

                is PickerUiState.Results ->
                    if (current.stops.isEmpty()) {
                        item { MessageItem(stringResource(R.string.no_stops_found)) }
                    } else {
                        items(current.stops, key = { it.extId }) { stop ->
                            Button(
                                onClick = { viewModel.choose(stop, onPicked) },
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = stop.name,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
            }
        }
    }
}
