plugins {
  alias(libs.plugins.kotlin.jvm)
  alias(libs.plugins.kotlin.compose)
  alias(libs.plugins.compose.multiplatform)
  alias(libs.plugins.kotlin.serialization)
}

// The Argus-agnostic pieces of a desktop app around a bundled host, shared with embedders; see docs/desktop-kit.md.
kotlin { jvmToolchain(17) }

dependencies {
  api(project(":screens"))
  api(compose.desktop.common)
  api(libs.kotlinx.coroutines.swing)
  implementation(libs.jna)
  testImplementation(libs.kotlin.test)
  testImplementation(libs.junit)
  testImplementation(libs.kotlinx.coroutines.test)
}
