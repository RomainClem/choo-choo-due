package dk.nexttrain.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Models for the Rejseplanen Labs API 2.0 (HAFAS ReST).
 *
 * A port of `mobile/services/rejseplanen/types.ts` — change the two together.
 * The full schema (`rejseplanens-api.xml`) is large; only the fields the watch
 * actually consumes are modelled.
 *
 * HAFAS dates/times are local strings with no timezone: date "YYYY-MM-DD",
 * time "HH:MM:SS". Realtime values live in the `rt*` fields and win when present.
 */

/** Every response can carry a functional error, even with HTTP 200. */
interface HafasResponse {
    val errorCode: String?
    val errorText: String?
}

/**
 * Lenient on purpose. Real payloads carry far more than we model, and
 * kotlinx-serialization throws on unknown keys by default — unlike JSON.parse,
 * which is why the TypeScript client needs no equivalent.
 */
val hafasJson: Json = Json {
    ignoreUnknownKeys = true
    isLenient = true
    coerceInputValues = true
}

/** A stop/station returned by the location.* services. */
@Serializable
data class StopLocation(
    val id: String = "",
    /** External (stable) ID — this is what departureBoard takes as `id`. */
    val extId: String = "",
    val name: String = "",
    val lat: Double? = null,
    val lon: Double? = null,
    /** Distance in metres; only present in nearbystops responses. */
    val dist: Int? = null,
    /** Match quality [0-100]; only present in location.name responses. */
    val weight: Int? = null,
)

/** Wrapper entry in the mixed stop/coord list some deployments return. */
@Serializable
data class StopLocationEntry(
    @SerialName("StopLocation") val stopLocation: StopLocation? = null,
)

/**
 * location.name / location.nearbystops.
 *
 * Two shapes are in the wild: a flat `StopLocation` array, and the
 * `stopLocationOrCoordLocation` wrapper list. Both are modelled because both
 * occur — see `extractStops`.
 */
@Serializable
data class LocationResponse(
    val stopLocationOrCoordLocation: List<StopLocationEntry>? = null,
    @SerialName("StopLocation") val stopLocation: List<StopLocation>? = null,
    override val errorCode: String? = null,
    override val errorText: String? = null,
) : HafasResponse

/** A single departure from a stop's departure board. */
@Serializable
data class Departure(
    /** Display name of the service, e.g. "Re 2210" or "Bus 5C". */
    val name: String = "",
    /** Head sign / final destination text. */
    val direction: String? = null,
    /** Scheduled date "YYYY-MM-DD". */
    val date: String = "",
    /** Scheduled time "HH:MM:SS". */
    val time: String = "",
    /** Realtime date, if available. */
    val rtDate: String? = null,
    /** Realtime time, if available — prefer over [time] when present. */
    val rtTime: String? = null,
    /** Scheduled platform/track. */
    val track: String? = null,
    /** Realtime platform/track. */
    val rtTrack: String? = null,
    val cancelled: Boolean = false,
)

@Serializable
data class DepartureBoardResponse(
    // HAFAS omits empty collections rather than sending [], so this is nullable.
    @SerialName("Departure") val departure: List<Departure>? = null,
    override val errorCode: String? = null,
    override val errorText: String? = null,
) : HafasResponse
