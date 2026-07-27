pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "next-train-watch"

// Two modules, split along a line the build host forces on us: this repo lives
// on a Windows-on-ARM machine, and Google ships no linux/aarch64 build of aapt2
// (b/227219818). Anything with the Android plugin can therefore only be built in
// CI. `core` is a plain Kotlin/JVM library — no Android plugin, no aapt2 — so the
// HAFAS parsing, the part that most needs testing, stays verifiable locally.
include(":core")
include(":app")
