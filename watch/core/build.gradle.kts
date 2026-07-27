import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

// Deliberately a plain Kotlin/JVM library, not an Android library.
//
// Google ships no linux/aarch64 aapt2, so on this machine nothing with the
// Android plugin can be built locally at all. Keeping the HAFAS models, parsing
// and HTTP client out of the Android world means `./gradlew :core:test` runs
// here, natively, with no emulation — which matters because this code is a port
// of ../../mobile/services/rejseplanen/ and the two must not drift.
//
// Nothing in here may import android.*. Java 17 + java.time is safe on the
// consuming side because :app sets minSdk 33 (java.time needs API 26).
//
// Target 17 without requiring a JDK 17 *installation*: `jvmToolchain(17)` makes
// Gradle hunt for one and fail on a machine that only has 21. `release` also
// stops javac linking against APIs that exist in 21 but not 17.
kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

tasks.withType<JavaCompile>().configureEach {
    options.release.set(17)
}

dependencies {
    api(libs.kotlinx.serialization.json)
    api(libs.kotlinx.coroutines.core)
    api(libs.okhttp)

    testImplementation(kotlin("test"))
    testImplementation(libs.kotlinx.coroutines.test)
}

tasks.test {
    useJUnit()
    testLogging {
        events("passed", "skipped", "failed")
    }
}
