plugins {
  alias(libs.plugins.kotlin.multiplatform)
  alias(libs.plugins.android.library)
  alias(libs.plugins.kotlin.compose)
  alias(libs.plugins.compose.multiplatform)
}

// FFmpeg's natives for the OS this builds on: each desktop package is built on its own OS.
val javacppPlatform: String = run {
  val os = System.getProperty("os.name")
  val arm = System.getProperty("os.arch") in setOf("aarch64", "arm64")
  when {
    os.startsWith("Windows") -> "windows-x86_64"
    os.startsWith("Mac") -> if (arm) "macosx-arm64" else "macosx-x86_64"
    else -> if (arm) "linux-arm64" else "linux-x86_64"
  }
}

val desktopFileIcons = tasks.register<Sync>("desktopFileIcons") {
  from("src/androidMain/res/drawable") {
    include("fileicon_*.xml")
    into("fileicons")
  }
  into(layout.buildDirectory.dir("generated/desktopFileIcons"))
}

kotlin {
  jvmToolchain(17)
  androidTarget()
  jvm("desktop")

  sourceSets {
    commonMain.dependencies {
      api(project(":core"))
      api(compose.runtime)
      api(compose.ui)
      api(compose.foundation)
      api(compose.material3)
      api(compose.materialIconsExtended)
      api(compose.components.uiToolingPreview)
      api(libs.jb.lifecycle.runtime.compose)
      implementation(libs.coil.compose)
      implementation(libs.coil.network.okhttp)
      implementation(libs.okhttp)
      implementation(libs.androidx.collection)
    }
    androidMain.dependencies {
      // Pins the Android app to the same Compose it shipped with before the multiplatform move.
      api(project.dependencies.platform(libs.compose.bom))
      api(libs.compose.ui)
      api(libs.compose.foundation)
      api(libs.compose.material3)
      api(libs.compose.material.icons)
      api(libs.compose.ui.tooling.preview)
      api(libs.lifecycle.runtime.compose)
      implementation(libs.activity.compose)
      implementation(libs.lifecycle.process)
    }
    val desktopMain by getting {
      // FileIcons.json and the file icons, which Android bundles as assets and drawables.
      resources.srcDir("src/androidMain/assets")
      resources.srcDir(desktopFileIcons)
      dependencies {
        implementation(compose.desktop.common)
        implementation(libs.kotlinx.coroutines.swing)
        implementation(libs.pdfbox)
        api(libs.kcef)
        implementation(libs.ffmpeg)
        implementation(libs.javacpp)
        implementation("${libs.ffmpeg.get()}:$javacppPlatform")
        implementation("${libs.javacpp.get()}:$javacppPlatform")
        implementation(libs.kotlinx.serialization.json)
      }
    }
    val desktopTest by getting {
      dependencies {
        // Skia's natives for this machine, so the image editor's drawing runs in tests.
        implementation(compose.desktop.currentOs)
        implementation(libs.kotlin.test)
        implementation(libs.junit)
        implementation(libs.kotlinx.coroutines.test)
      }
    }
  }
}

android {
  namespace = "dev.houwert.argus.ui"
  compileSdk = 36
  defaultConfig { minSdk = 29 }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
  buildFeatures { compose = true }
}

dependencies {
  "debugImplementation"(libs.compose.ui.tooling)
  "testImplementation"(libs.junit)
  "testImplementation"(libs.kotlinx.coroutines.test)
}

// No window server for unit tests: AppKit can't start in a Gradle worker.
tasks.matching { it.name == "desktopTest" }.configureEach { (this as Test).systemProperty("java.awt.headless", "true") }
