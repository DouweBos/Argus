plugins {
  alias(libs.plugins.kotlin.multiplatform)
  alias(libs.plugins.android.library)
  alias(libs.plugins.kotlin.compose)
  alias(libs.plugins.compose.multiplatform)
  alias(libs.plugins.kotlin.serialization)
}

// Screens shared by the Android app and the desktop app: they compose `:ui` over the stores in `:core`.
kotlin {
  jvmToolchain(17)
  androidTarget()
  jvm("desktop")

  sourceSets {
    commonMain.dependencies {
      api(project(":ui"))
      api(libs.jb.navigation.compose)
      api(libs.jb.lifecycle.viewmodel.compose)
      implementation(libs.jb.ui.backhandler)
    }
  }
}

android {
  namespace = "dev.houwert.argus.screens"
  compileSdk = 36
  defaultConfig { minSdk = 29 }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
  buildFeatures { compose = true }
}
