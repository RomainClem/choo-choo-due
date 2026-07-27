package dk.nexttrain.watch.ui.departures

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dk.nexttrain.core.NormalisedDeparture
import dk.nexttrain.core.RejseplanenApi
import dk.nexttrain.core.RejseplanenException
import java.io.IOException
import java.time.Instant
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update

sealed interface DeparturesUiState {
    data object Loading : DeparturesUiState

    data class Ready(val departures: List<NormalisedDeparture>) : DeparturesUiState

    data class Failed(val message: String, val quotaExhausted: Boolean) : DeparturesUiState
}

class DeparturesViewModel(
    private val api: RejseplanenApi,
    private val extId: String,
) : ViewModel() {

    private val reloads = MutableStateFlow(0)

    /**
     * The board, refreshed on an interval.
     *
     * `WhileSubscribed` is the important part: collection stops when the screen
     * leaves STARTED, so the radio does not wake every minute while the watch is
     * on your wrist doing nothing. Without it this is a battery bug.
     */
    @OptIn(ExperimentalCoroutinesApi::class)
    val state: StateFlow<DeparturesUiState> =
        reloads
            .flatMapLatest {
                flow {
                    while (true) {
                        emit(load())
                        delay(REFRESH_INTERVAL_MS)
                    }
                }
            }
            .stateIn(
                scope = viewModelScope,
                started = SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS),
                initialValue = DeparturesUiState.Loading,
            )

    /**
     * A clock, separate from the data.
     *
     * The countdown must keep ticking between fetches — deriving it from an
     * instant captured at composition would freeze the numbers. Minute
     * granularity does not need a one-second tick.
     */
    val now: StateFlow<Instant> =
        flow {
            while (true) {
                emit(Instant.now())
                delay(TICK_INTERVAL_MS)
            }
        }
            .stateIn(
                scope = viewModelScope,
                started = SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS),
                initialValue = Instant.now(),
            )

    fun refresh() = reloads.update { it + 1 }

    private suspend fun load(): DeparturesUiState =
        try {
            DeparturesUiState.Ready(api.departureBoardNormalised(extId))
        } catch (e: RejseplanenException) {
            // Must be caught before IOException — it is one.
            DeparturesUiState.Failed(
                message = e.message ?: "Rejseplanen error",
                quotaExhausted = e.code == QUOTA_ERROR_CODE,
            )
        } catch (e: IOException) {
            DeparturesUiState.Failed(message = e.message ?: "No connection", quotaExhausted = false)
        }

    companion object {
        /**
         * The phone polls every 30s. The watch is deliberately slower: both
         * clients draw on one monthly quota, and the countdown ticks locally in
         * between, so the visible difference is nil.
         */
        const val REFRESH_INTERVAL_MS = 60_000L
        const val TICK_INTERVAL_MS = 5_000L
        const val STOP_TIMEOUT_MS = 5_000L
        const val QUOTA_ERROR_CODE = "API_QUOTA"
    }
}
