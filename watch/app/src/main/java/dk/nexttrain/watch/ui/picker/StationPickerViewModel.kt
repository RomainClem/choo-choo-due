package dk.nexttrain.watch.ui.picker

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dk.nexttrain.core.RejseplanenApi
import dk.nexttrain.core.RejseplanenException
import dk.nexttrain.core.StopLocation
import dk.nexttrain.watch.data.FavouriteStopStore
import dk.nexttrain.watch.data.SavedStop
import java.io.IOException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed interface PickerUiState {
    /** Nothing searched yet — the screen offers the input button and nothing else. */
    data object Idle : PickerUiState

    data object Searching : PickerUiState

    data class Results(val stops: List<StopLocation>) : PickerUiState

    data class Failed(val message: String) : PickerUiState
}

class StationPickerViewModel(
    private val api: RejseplanenApi,
    private val favourites: FavouriteStopStore,
) : ViewModel() {

    private val _state = MutableStateFlow<PickerUiState>(PickerUiState.Idle)
    val state: StateFlow<PickerUiState> = _state.asStateFlow()

    fun search(query: String) {
        viewModelScope.launch {
            _state.value = PickerUiState.Searching
            _state.value =
                try {
                    PickerUiState.Results(api.searchStops(query))
                } catch (e: RejseplanenException) {
                    PickerUiState.Failed(e.message ?: "Rejseplanen error")
                } catch (e: IOException) {
                    PickerUiState.Failed(e.message ?: "No connection")
                }
        }
    }

    /** Persist the choice, then report back so the caller can navigate. */
    fun choose(stop: StopLocation, onSaved: () -> Unit) {
        viewModelScope.launch {
            favourites.save(SavedStop(extId = stop.extId, name = stop.name))
            onSaved()
        }
    }
}
