package dk.nexttrain.watch

import android.app.Application
import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore
import dk.nexttrain.core.RejseplanenApi
import dk.nexttrain.core.RejseplanenClient
import dk.nexttrain.watch.data.FavouriteStopStore

private val Context.favouriteDataStore: DataStore<Preferences> by
    preferencesDataStore(name = "favourite_stop")

/**
 * Hand-rolled dependency container.
 *
 * One HTTP client, one store, two view models — a DI framework would be more
 * ceremony than the thing it wires up.
 */
class AppContainer(context: Context) {
    val api: RejseplanenApi =
        RejseplanenApi(
            RejseplanenClient(
                baseUrl = BuildConfig.BASE_URL,
                accessId = BuildConfig.ACCESS_ID,
            ),
        )

    val favourites: FavouriteStopStore =
        FavouriteStopStore(
            dataStore = context.favouriteDataStore,
            seedExtId = BuildConfig.DEFAULT_STOP_EXT_ID,
            seedName = BuildConfig.DEFAULT_STOP_NAME,
        )
}

class NextTrainApplication : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}
