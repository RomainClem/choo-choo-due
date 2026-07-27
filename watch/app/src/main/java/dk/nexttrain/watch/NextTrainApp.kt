package dk.nexttrain.watch

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController
import dk.nexttrain.watch.data.FavouriteState
import dk.nexttrain.watch.ui.components.LoadingItem
import dk.nexttrain.watch.ui.departures.DeparturesScreen
import dk.nexttrain.watch.ui.picker.StationPickerScreen

private object Routes {
    const val DEPARTURES = "departures"
    const val PICKER = "picker"
}

@Composable
fun NextTrainApp(container: AppContainer) {
    val favourite by
        container.favourites.favourite.collectAsState(initial = FavouriteState.Unresolved)

    // AppScaffold owns TimeText across screens. Keep it: on a departure board,
    // the current time is half the information.
    AppScaffold {
        when (val state = favourite) {
            // Still reading DataStore — anything else here flashes the wrong screen.
            FavouriteState.Unresolved -> LoadingItem()

            else -> {
                val navController = rememberSwipeDismissableNavController()
                val chosen = state as? FavouriteState.Chosen

                SwipeDismissableNavHost(
                    navController = navController,
                    startDestination =
                        if (chosen == null) Routes.PICKER else Routes.DEPARTURES,
                ) {
                    composable(Routes.DEPARTURES) {
                        // Reachable only once a favourite exists: the start
                        // destination is the picker until one is saved, and the
                        // picker saves before it navigates.
                        chosen?.let {
                            DeparturesScreen(
                                stop = it.stop,
                                api = container.api,
                                onChangeStation = { navController.navigate(Routes.PICKER) },
                            )
                        }
                    }

                    composable(Routes.PICKER) {
                        StationPickerScreen(
                            api = container.api,
                            favourites = container.favourites,
                            onPicked = {
                                // On first run there is no departures entry to
                                // return to, so fall back to navigating and
                                // dropping the picker off the back stack —
                                // swiping back from the board should exit.
                                val popped =
                                    navController.popBackStack(
                                        route = Routes.DEPARTURES,
                                        inclusive = false,
                                    )
                                if (!popped) {
                                    navController.navigate(Routes.DEPARTURES) {
                                        popUpTo(Routes.PICKER) { inclusive = true }
                                    }
                                }
                            },
                        )
                    }
                }
            }
        }
    }
}
