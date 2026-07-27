package dk.nexttrain.core

import kotlinx.serialization.serializer

/**
 * Typed wrappers around the two endpoints the watch uses.
 * A port of `mobile/services/rejseplanen/api.ts`.
 *
 * `location.nearbystops` is deliberately absent: GPS station discovery is a
 * phone feature, and adding it here would mean a location permission for a
 * screen you use once.
 */
class RejseplanenApi(private val client: RejseplanenClient) {

    /**
     * Autocomplete-style stop search by name.
     * Blank input returns empty *without* a request, as in the original.
     */
    suspend fun searchStops(input: String): List<StopLocation> {
        val trimmed = input.trim()
        if (trimmed.isEmpty()) return emptyList()
        val response =
            client.get("location.name", mapOf("input" to trimmed), serializer<LocationResponse>())
        return extractStops(response)
    }

    /** Raw departure board for a stop, by extId. */
    suspend fun departureBoard(extId: String): List<Departure> {
        val response = client.get(
            "departureBoard",
            mapOf(
                "id" to extId,
                "duration" to "120",
                // The phone asks for 30. Nobody scrolls past ten rows on a 1.4"
                // screen, and a smaller payload matters on a watch radio.
                "maxJourneys" to "10",
            ),
            serializer<DepartureBoardResponse>(),
        )
        return response.departure ?: emptyList()
    }

    /** Departure board, normalised and sorted by effective time. */
    suspend fun departureBoardNormalised(extId: String): List<NormalisedDeparture> =
        departureBoard(extId).normalised()
}

/**
 * Tolerant extraction of stops from either JSON shape the API may return —
 * a flat array, or the `stopLocationOrCoordLocation` wrapper list whose
 * non-stop (coordinate) entries must be dropped.
 */
fun extractStops(response: LocationResponse): List<StopLocation> {
    response.stopLocation?.let { return it }
    return response.stopLocationOrCoordLocation.orEmpty().mapNotNull { it.stopLocation }
}
