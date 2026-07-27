// Plugins are resolved here and applied in the module builds.
// See gradle.properties for why android.builtInKotlin is off.
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
}

/**
 * Everything that works without a runnable aapt2.
 *
 * On linux/aarch64 there is no aapt2 binary, so `assembleDebug` and `lintDebug`
 * can only run in CI. These two tasks still catch the great majority of
 * mistakes — the unit tests cover the HAFAS port, and compileDebugKotlin
 * type-checks every Compose call in the app.
 */
tasks.register("checkLocal") {
    group = "verification"
    description = "Unit tests and Kotlin type-checking — the parts that run without aapt2."
    dependsOn(":core:test", ":app:compileDebugKotlin")
}
