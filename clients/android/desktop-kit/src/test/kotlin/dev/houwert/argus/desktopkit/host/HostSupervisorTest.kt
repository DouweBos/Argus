package dev.houwert.argus.desktopkit.host

import java.io.File
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout

@OptIn(ExperimentalCoroutinesApi::class)
class HostSupervisorTest {
  private val home: File = Files.createTempDirectory("argus-sup").toFile()
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO.limitedParallelism(1))

  @AfterTest fun tearDown() {
    scope.cancel()
    home.deleteRecursively()
  }

  /** A stand-in for node: prints the readiness line, then lives for [seconds] and exits with [code]. */
  private fun fakeNode(seconds: Int, code: Int = 0, ready: Boolean = true): String {
    val script = File(home, "node-$seconds-$code.sh")
    script.writeText("#!/bin/sh\n${if (ready) "echo \"UI socket: \$6\"\n" else ""}sleep $seconds\nexit $code\n")
    script.setExecutable(true)
    return script.path
  }

  private val profile = HostProfile("test host", "TEST_HOME", "TEST_RESOURCES", listOf("--heap"), listOf("--desktop"), setOf("desktop"))

  private fun config(node: String, attachOnly: Boolean = false) =
    HostSupervisor.Configuration(node = node, hostScript = File(home, "host.js"), resources = null, home = home, profile = profile, attachOnly = attachOnly)

  @Test fun passesTheProfilesFlagsAndItsOwn() {
    val args = config("node").arguments(42)
    assertEquals(listOf("node", "--heap", File(home, "host.js").path, "--desktop", "--ui-socket", File(home, "host.sock").path, "--owner-pid", "42"), args)
  }

  @Test fun startsTheHostWithTheProfilesEnvironment() = runBlocking {
    val script = File(home, "env.sh")
    script.writeText("#!/bin/sh\necho \"home=\$TEST_HOME\"\necho \"UI socket: x\"\nsleep 30\n")
    script.setExecutable(true)
    val supervisor = HostSupervisor(config(script.path), scope)
    supervisor.start()
    withTimeout(10.seconds) { supervisor.state.first { it == HostSupervisor.State.Running } }
    assertTrue(File(home, "logs/host.log").readText().contains("home=${home.path}"))
    supervisor.stop(2.seconds)
  }

  @Test fun backsOffPerRecentCrash() {
    assertEquals(500.milliseconds, HostSupervisor.restartDelay(1))
    assertEquals(1000.milliseconds, HostSupervisor.restartDelay(2))
    assertEquals(8000.milliseconds, HostSupervisor.restartDelay(9))
  }

  @Test fun comparesPipesWithoutCaseAndSocketsByPath() {
    assertTrue(HostSupervisor.sameSocket("""\\.\pipe\argus-ABC-host""", """\\.\pipe\argus-abc-host"""))
    assertTrue(HostSupervisor.sameSocket(File(home, "host.sock").path, File(home, "./host.sock").path))
    assertFalse(HostSupervisor.sameSocket(File(home, "a.sock").path, File(home, "b.sock").path))
  }

  @Test fun runsTheHostAndLogsItsOutput() = runBlocking {
    val supervisor = HostSupervisor(config(fakeNode(30)), scope)
    supervisor.start()
    withTimeout(10.seconds) { supervisor.state.first { it == HostSupervisor.State.Running } }
    assertEquals(File(home, "host.sock").path, supervisor.socketPath)
    assertTrue(File(home, "logs/host.log").readText().contains("UI socket: "))
    supervisor.stop(2.seconds)
    assertEquals(HostSupervisor.State.Stopped, supervisor.state.value)
  }

  @Test fun restartsACrashedHost() = runBlocking {
    val events = mutableListOf<HostSupervisor.Event>()
    val supervisor = HostSupervisor(config(fakeNode(0, code = 1, ready = false)), scope)
    supervisor.onEvent = { events += it }
    supervisor.start()
    withTimeout(10.seconds) { supervisor.state.first { it is HostSupervisor.State.Restarting } }
    supervisor.stop(1.seconds)
    assertIs<HostSupervisor.Event.Crashed>(events.first())
    Unit
  }

  @Test fun attachOnlyWaitsAndAttachesToAnAdvertisedHost() = runBlocking {
    val supervisor = HostSupervisor(config("node", attachOnly = true), scope, ownerPid = 1)
    supervisor.start()
    assertEquals(HostSupervisor.State.WaitingForHost, supervisor.state.value)
    val holder = HostLockRecord(pid = ProcessHandle.current().pid(), ownerPid = 99, owner = "mac", socket = File(home, "host.sock").path, protocol = 1)
    withTimeout(5.seconds) {
      kotlinx.coroutines.withContext(scope.coroutineContext) { supervisor.lockMoved(holder) }
    }
    assertEquals(HostSupervisor.State.Attached(holder), supervisor.state.value)
    assertEquals(holder.socket, supervisor.socketPath)
    supervisor.stop()
    Unit
  }

  @Test fun neverAttachesToAnotherHomesSocketOrAnOldProtocol() {
    val supervisor = HostSupervisor(config("node"), scope, ownerPid = 1)
    val ours = File(home, "host.sock").path
    assertTrue(supervisor.canAttach(HostLockRecord(pid = 5, ownerPid = 2, socket = ours, protocol = 1)))
    assertFalse(supervisor.canAttach(HostLockRecord(pid = 5, ownerPid = 2, socket = "/elsewhere/host.sock", protocol = 1)))
    assertFalse(supervisor.canAttach(HostLockRecord(pid = 5, ownerPid = 2, socket = ours, protocol = 2)))
    assertFalse(supervisor.canAttach(HostLockRecord(pid = 5, ownerPid = 1, socket = ours, protocol = 1)))
  }
}

class HostLockTest {
  @Test fun readsTheHostsRecord() {
    val record = HostLock.parse("""{"pid":10,"owner_pid":11,"owner":"electron","started_at":5,"socket":"/h/host.sock","protocol":1,"extra":true}""")!!
    assertEquals(11, record.ownerPid)
    assertTrue(record.attachable)
    val bare = HostLock.parse("""{"pid":10}""")!!
    assertEquals(10, bare.ownerPid)
    assertFalse(bare.attachable)
    assertNull(HostLock.parse("not json"))
  }

  @Test fun aLockOfAGoneProcessIsFree() {
    val home = Files.createTempDirectory("argus-lock").toFile()
    try {
      HostLock.file(home).writeText("""{"pid":${Long.MAX_VALUE / 2}}""")
      assertNull(HostLock.read(home))
      HostLock.file(home).writeText("""{"pid":${ProcessHandle.current().pid()}}""")
      assertEquals(ProcessHandle.current().pid(), HostLock.read(home)?.pid)
    } finally {
      home.deleteRecursively()
    }
  }
}
