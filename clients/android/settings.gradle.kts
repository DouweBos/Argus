pluginManagement {
  repositories {
    google()
    mavenCentral()
    gradlePluginPortal()
  }
}

dependencyResolutionManagement {
  repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
  repositories {
    google()
    mavenCentral()
    // JOGL for the desktop's embedded Chromium (KCEF).
    // JediTerm, the desktop's terminal emulator.
    maven("https://packages.jetbrains.team/maven/p/ij/intellij-dependencies") { content { includeGroup("org.jetbrains.jediterm") } }
    maven("https://jogamp.org/deployment/maven") { content { includeGroupByRegex("org\\.jogamp.*") } }
  }
}

rootProject.name = "ArgusAndroid"

include(":kit", ":core", ":ui", ":screens", ":app", ":desktop-kit", ":desktop")
