import org.jetbrains.compose.desktop.application.dsl.TargetFormat

plugins {
  alias(libs.plugins.kotlin.jvm)
  alias(libs.plugins.kotlin.compose)
  alias(libs.plugins.compose.multiplatform)
  alias(libs.plugins.kotlin.serialization)
}

kotlin { jvmToolchain(17) }

// One version across every app: the release workflow's ARGUS_DESKTOP_VERSION, else package.json's without a pre-release suffix.
val packageVersion: String = providers.environmentVariable("ARGUS_DESKTOP_VERSION").orElse(
  providers.fileContents(rootProject.layout.projectDirectory.file("../../package.json")).asText
    .map { Regex("\"version\"\\s*:\\s*\"([^\"]+)\"").find(it)?.groupValues?.get(1) ?: "0.0.0" },
).get().substringBefore('-')
val buildNumber: String = providers.environmentVariable("ARGUS_BUILD_NUMBER").orElse("1").get()
val updateChannel: String = providers.environmentVariable("ARGUS_UPDATE_CHANNEL").orElse("latest").get()
val checkoutRoot: String = rootProject.layout.projectDirectory.dir("../..").asFile.canonicalPath

dependencies {
  implementation(project(":desktop-kit"))
  implementation(compose.desktop.currentOs)
  implementation(libs.kotlinx.coroutines.swing)
  implementation(libs.jna)
  implementation(libs.pdfbox)
  implementation(libs.jediterm.ui)
  implementation(libs.jediterm.core)
  testImplementation(libs.kotlin.test)
  testImplementation(libs.junit)
  testImplementation(libs.kotlinx.coroutines.test)
}

// The staged host (`pnpm build:desktop-host`), bundled as the app resource `host/`.
val desktopResources = layout.buildDirectory.dir("desktopResources")
val stageDesktopHost = tasks.register<Sync>("stageDesktopHost") {
  providers.environmentVariable("ARGUS_DESKTOP_HOST_DIR").orNull?.let { dir -> from(dir) { into("common/host") } }
  into(desktopResources)
}

compose.desktop {
  application {
    mainClass = "dev.houwert.argus.desktop.MainKt"
    jvmArgs += listOf("-Dargus.version=$packageVersion", "-Dargus.build=$buildNumber", "-Dargus.channel=$updateChannel")
    // The embedded Chromium (KCEF) reaches into AWT's peers to host its native view.
    jvmArgs += listOf("java.awt.peer", "sun.awt", "sun.lwawt", "sun.lwawt.macosx").map { "--add-opens=java.desktop/$it=ALL-UNNAMED" }
    // kotlinx.serialization and coroutines don't survive ProGuard's defaults; the size win is small.
    buildTypes.release.proguard { isEnabled.set(false) }
    nativeDistributions {
      targetFormats(TargetFormat.Msi, TargetFormat.Deb)
      packageName = "Argus"
      packageVersion = packageVersion
      description = "Agentic IDE for front-end development"
      vendor = "Houwert"
      licenseFile.set(rootProject.file("../../LICENSE"))
      appResourcesRootDir.set(desktopResources)
      // jdk.unsupported for JNA, java.net.http for the updater, java.prefs for the window state.
      modules("java.net.http", "java.prefs", "jdk.unsupported", "java.naming")
      windows {
        // Fixed forever: it is how an MSI recognises an older Argus to upgrade.
        upgradeUuid = "6f3a7c2e-9b1d-4e8a-a5c4-2d7e0b9f1a63"
        menuGroup = "Argus"
        perUserInstall = true
        shortcut = true
        dirChooser = false
      }
      linux {
        packageName = "argus"
        debMaintainer = "douwe@douwebos.nl"
        menuGroup = "Development"
        shortcut = true
      }
      // Local `createDistributable` on a Mac only: macOS refuses a 0.x version.
      macOS { packageVersion = "1.0.0" }
    }
  }
}

tasks.matching { it.name.startsWith("prepareAppResources") }.configureEach { dependsOn(stageDesktopHost) }

// `:desktop:run` is a dev build: its own home (never ~/.argus) and the checkout's host.
tasks.withType<JavaExec>().configureEach {
  systemProperty("argus.dev", "true")
  // A dev run that was stopped mid-launch would otherwise ask to reopen its windows next time.
  if (System.getProperty("os.name").startsWith("Mac")) doFirst { args = args.orEmpty() + listOf("-ApplePersistenceIgnoreState", "YES") }
  systemProperty("argus.checkout", checkoutRoot)
  System.getenv("ARGUS_HOME")?.let { environment("ARGUS_HOME", it) }
  // DevDriver's knobs, for looking at a state without clicking.
  System.getenv().filterKeys { it.startsWith("ARGUS_DEV_") }.forEach { (key, value) -> environment(key, value) }
}

// The runtime panels on their own, for development until the shell hosts them (see RuntimePreview.kt).
tasks.register<JavaExec>("runtimePreview") {
  mainClass.set("dev.houwert.argus.desktop.runtime.RuntimePreviewKt")
  classpath = sourceSets["main"].runtimeClasspath
  jvmArgs(compose.desktop.application.jvmArgs)
  javaLauncher.set(javaToolchains.launcherFor { languageVersion.set(JavaLanguageVersion.of(17)) })
  listOf("argus.preview.tab", "argus.preview.shot", "argus.preview.theme", "argus.preview.wait").forEach { key ->
    providers.gradleProperty(key).orNull?.let { systemProperty(key, it) }
  }
}

