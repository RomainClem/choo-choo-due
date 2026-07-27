import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    // No Kotlin plugin: AGP 9 compiles Kotlin itself, and applying
    // org.jetbrains.kotlin.android is an outright error under the new DSL.
    alias(libs.plugins.kotlin.compose)
}

/**
 * Secrets come from a git-ignored `local.properties`, with an environment
 * fallback so CI can build without one. See `local.properties.example`.
 */
val localProps =
    Properties().apply {
        rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
    }

fun secret(key: String, env: String): String =
    System.getenv(env) ?: localProps.getProperty(key) ?: ""

val liveBaseUrl = "https://www.rejseplanen.dk/api"

// When set, debug builds talk to the local Bun mock server instead of the live
// API. Mirrors `bun run start:mock` on the phone side: the app code is
// identical, only the base URL differs.
val debugBaseUrl = secret("rejseplanen.debugBaseUrl", "REJSEPLANEN_DEBUG_BASE_URL")
val mocking = debugBaseUrl.isNotEmpty()

android {
    namespace = "dk.nexttrain.watch"
    compileSdk = 36

    defaultConfig {
        applicationId = "dk.nexttrain.watch"
        // Wear OS 4. The Pixel Watch 3 runs Wear OS 6 (API 36); 33 covers every
        // still-supported watch. Crucially it is >= 26, so java.time works with
        // no core library desugaring — do not add coreLibraryDesugaring here.
        minSdk = 33
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"

        // Seeds the favourite on first launch so the picker can be skipped.
        // Empty is fine — the app then opens straight onto the picker.
        buildConfigField(
            "String",
            "DEFAULT_STOP_EXT_ID",
            "\"${secret("rejseplanen.defaultStopExtId", "REJSEPLANEN_DEFAULT_STOP_EXT_ID")}\"",
        )
        buildConfigField(
            "String",
            "DEFAULT_STOP_NAME",
            "\"${secret("rejseplanen.defaultStopName", "REJSEPLANEN_DEFAULT_STOP_NAME")}\"",
        )
    }

    buildFeatures {
        compose = true
        // Off by default since AGP 8; the API key plumbing above needs it.
        buildConfig = true
    }

    buildTypes {
        debug {
            // When pointed at the mock server the access id is replaced too, so
            // a debug build physically cannot authenticate against the live API
            // and spend quota. Same guarantee scripts/dev-mock.ts gives Expo.
            buildConfigField("String", "BASE_URL", "\"${if (mocking) debugBaseUrl else liveBaseUrl}\"")
            buildConfigField(
                "String",
                "ACCESS_ID",
                "\"${if (mocking) "mock-access-id" else secret("rejseplanen.accessId", "REJSEPLANEN_ACCESS_ID")}\"",
            )
        }
        release {
            buildConfigField("String", "BASE_URL", "\"$liveBaseUrl\"")
            buildConfigField(
                "String",
                "ACCESS_ID",
                "\"${secret("rejseplanen.accessId", "REJSEPLANEN_ACCESS_ID")}\"",
            )
            isMinifyEnabled = true
            isShrinkResources = true
            // Personal sideload only. A real keystore would be needed to
            // distribute this anywhere.
            signingConfig = signingConfigs.getByName("debug")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // The HAFAS models, parsing and HTTP client — a plain JVM module so it can
    // be built and tested without the Android toolchain. See settings.gradle.kts.
    implementation(project(":core"))

    implementation(platform(libs.compose.bom))
    implementation(libs.wear.compose.material3)
    implementation(libs.wear.compose.foundation)
    implementation(libs.wear.compose.navigation)
    implementation(libs.wear.input)
    implementation(libs.wear.tooling.preview)

    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.datastore.preferences)

    implementation(libs.compose.ui.tooling.preview)
    debugImplementation(libs.compose.ui.tooling)
}
