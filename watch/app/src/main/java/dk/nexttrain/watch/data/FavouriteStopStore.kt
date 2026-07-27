package dk.nexttrain.watch.data

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

/** The one stop the watch opens onto. */
data class SavedStop(val extId: String, val name: String)

/**
 * Three states, not two.
 *
 * Reading DataStore is asynchronous, so "not answered yet" has to be
 * distinguishable from "nothing saved" — collapsing them makes the picker flash
 * for a frame on every cold start, which reads as a bug.
 */
sealed interface FavouriteState {
    /** DataStore has not emitted yet. */
    data object Unresolved : FavouriteState

    /** No favourite chosen, and no build-time seed — show the picker. */
    data object None : FavouriteState

    data class Chosen(val stop: SavedStop) : FavouriteState
}

/**
 * The single favourite stop, persisted on the watch.
 *
 * Deliberately not synced with the phone's zustand store: the watch app is
 * standalone, so there is no Data Layer connection to sync over and nothing to
 * keep consistent.
 */
class FavouriteStopStore(
    private val dataStore: DataStore<Preferences>,
    private val seedExtId: String = "",
    private val seedName: String = "",
) {
    private val extIdKey = stringPreferencesKey("stop_ext_id")
    private val nameKey = stringPreferencesKey("stop_name")

    /**
     * The current favourite.
     *
     * A build-time seed (`rejseplanen.defaultStopExtId` in local.properties)
     * stands in until something is saved, so a personal build can skip the
     * picker entirely on first launch.
     */
    val favourite: Flow<FavouriteState> =
        dataStore.data.map { prefs ->
            val extId = prefs[extIdKey] ?: seedExtId
            val name = prefs[nameKey] ?: seedName
            if (extId.isEmpty()) {
                FavouriteState.None
            } else {
                FavouriteState.Chosen(SavedStop(extId, name))
            }
        }

    suspend fun save(stop: SavedStop) {
        dataStore.edit { prefs ->
            prefs[extIdKey] = stop.extId
            prefs[nameKey] = stop.name
        }
    }
}
