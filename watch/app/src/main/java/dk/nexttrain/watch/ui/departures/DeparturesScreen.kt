package dk.nexttrain.watch.ui.departures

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
import dk.nexttrain.core.RejseplanenApi
import dk.nexttrain.watch.R
import dk.nexttrain.watch.data.SavedStop
import dk.nexttrain.watch.ui.components.DepartureRow
import dk.nexttrain.watch.ui.components.ErrorItem
import dk.nexttrain.watch.ui.components.LoadingItem
import dk.nexttrain.watch.ui.components.MessageItem

@Composable
fun DeparturesScreen(
    stop: SavedStop,
    api: RejseplanenApi,
    onChangeStation: () -> Unit,
    modifier: Modifier = Modifier,
) {
    // Keyed on the stop so picking a new station gets a fresh view model rather
    // than briefly showing the previous station's board.
    val viewModel: DeparturesViewModel =
        viewModel(
            key = stop.extId,
            factory = viewModelFactory {
                initializer { DeparturesViewModel(api, stop.extId) }
            },
        )

    val state by viewModel.state.collectAsStateWithLifecycle()
    val now by viewModel.now.collectAsStateWithLifecycle()
    val listState = rememberScalingLazyListState()

    val nowText = stringResource(R.string.now)
    val retryText = stringResource(R.string.retry)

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
            item {
                ListHeader {
                    Text(
                        text = stop.name,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            when (val current = state) {
                is DeparturesUiState.Loading -> item { LoadingItem() }

                is DeparturesUiState.Failed ->
                    item {
                        ErrorItem(
                            message =
                                if (current.quotaExhausted) {
                                    stringResource(R.string.quota_exceeded)
                                } else {
                                    current.message
                                },
                            retryLabel = retryText,
                            onRetry = viewModel::refresh,
                        )
                    }

                is DeparturesUiState.Ready ->
                    if (current.departures.isEmpty()) {
                        item { MessageItem(stringResource(R.string.no_departures)) }
                    } else {
                        items(current.departures, key = { it.key }) { departure ->
                            DepartureRow(departure = departure, now = now, nowText = nowText)
                        }
                    }
            }

            item {
                Button(onClick = viewModel::refresh, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.refresh))
                }
            }
            item {
                Button(onClick = onChangeStation, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.change_station))
                }
            }
        }
    }
}
