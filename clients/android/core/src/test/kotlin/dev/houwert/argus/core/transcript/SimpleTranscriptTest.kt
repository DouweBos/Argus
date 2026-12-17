package dev.houwert.argus.core.transcript

import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

// Same cases as client-core's simpleTranscript.test.ts and ArgusCore's SimpleTranscriptTests.
class SimpleTranscriptTest {
  private val iphone = "1B2C3D4E-0000-4000-8000-00000000ABCD"

  private fun esc(s: String) = s.replace("\\", "\\\\").replace("\"", "\\\"")

  private fun user(id: String) =
    decodeMessage("""{"id":"$id","role":"user","text_blocks":["make it orange"],"tool_calls":[]}""")

  private fun say(id: String, text: String, vararg calls: String) =
    decodeMessage("""{"id":"$id","role":"assistant","text_blocks":["${esc(text)}"],"tool_calls":[${calls.joinToString(",")}]}""")

  private fun work(id: String, vararg calls: String) =
    decodeMessage("""{"id":"$id","role":"assistant","text_blocks":[],"tool_calls":[${calls.joinToString(",")}]}""")

  private fun call(id: String, name: String, input: String = "{}", extra: String = """"status":"done"""", results: String = "[]") =
    """{"id":"$id","name":"$name","input":$input,"result_blocks":$results,$extra}"""

  private fun bash(id: String, command: String) = call(id, "Bash", """{"command":"${esc(command)}"}""")

  private fun screenshot(id: String, imageId: String) = call(
    id, "Read", """{"file_path":".playable/checked-ios.png"}""",
    results = """[{"type":"image","image_id":"$imageId","media_type":"image/png"}]""",
  )

  private fun decodeCall(json: String) = work("x", json).toolCalls[0]

  private fun shape(items: List<SimpleTranscript.Item>) = items.map { item ->
    when (item) {
      is SimpleTranscript.Item.Message ->
        "${item.message.role.rawValue}:${item.message.textBlocks.joinToString("")}${if (item.message.toolCalls.isNotEmpty()) "+calls" else ""}"
      is SimpleTranscript.Item.Steps -> "${if (item.working) "working" else "done"}:${item.labels.joinToString(" | ")}"
      is SimpleTranscript.Item.Image -> "image:${item.imageId}"
      is SimpleTranscript.Item.Decision -> "decision:${item.action}"
    }
  }

  private fun items(messages: List<RemoteMessage>, running: Boolean) = shape(SimpleTranscript.items(messages, running))

  @Test fun readsEditsInstallsAndDeviceChecksAndHidesTheRest() {
    assertEquals(SimpleTranscript.Step.Update, SimpleTranscript.step(decodeCall(call("1", "Write"))))
    assertEquals(SimpleTranscript.Step.Install, SimpleTranscript.step(decodeCall(bash("2", "npx expo install expo-haptics"))))
    assertEquals(SimpleTranscript.Step.Install, SimpleTranscript.step(decodeCall(bash("3", "pnpm add zod"))))
    assertEquals(
      SimpleTranscript.Step.Try("android"),
      SimpleTranscript.step(decodeCall(bash("4", "conductor tap-on --device emulator-5554 Roll"))),
    )
    assertEquals(
      SimpleTranscript.Step.Try("ios"),
      SimpleTranscript.step(decodeCall(bash("5", "conductor take-screenshot --device $iphone --output x.png"))),
    )
    assertEquals(SimpleTranscript.Step.Try(null), SimpleTranscript.step(decodeCall(bash("6", "conductor capture-ui"))))
    assertNull(SimpleTranscript.step(decodeCall(call("7", "Read"))))
    assertNull(SimpleTranscript.step(decodeCall(call("8", "Grep"))))
    assertNull(SimpleTranscript.step(decodeCall(bash("9", "npx tsc --noEmit"))))
    assertNull(SimpleTranscript.step(decodeCall(bash("10", "git commit -m 'x'"))))
  }

  @Test fun foldsAFinishedTurnIntoOneLineItsScreenshotAndTheReply() {
    assertEquals(
      listOf(
        "user:make it orange",
        "assistant:I'll make the button orange.",
        "assistant:Checking it on the iPhone.",
        "done:Updated your app | Tried it on the iPhone",
        "image:img-1",
        "assistant:Roll is orange now. Give it a tap!",
      ),
      items(
        listOf(
          user("u1"),
          say("a1", "I'll make the button orange."),
          work("a2", call("c1", "Read"), call("c2", "Edit")),
          say("a3", "Checking it on the iPhone.", bash("c3", "conductor tap-on --device $iphone Roll")),
          work("a4", screenshot("c4", "img-1")),
          say("a5", "Roll is orange now. Give it a tap!"),
        ),
        false,
      ),
    )
  }

  @Test fun showsEachUpdateTheAgentWritesWhileItWorksBeforeTheWorkingLine() {
    assertEquals(
      listOf("user:make it orange", "assistant:On it.", "assistant:Understood: the whole app should be orange.", "working:Updating your app"),
      items(
        listOf(user("u1"), say("a1", "On it.", call("c1", "Edit")), say("a2", "Understood: the whole app should be orange.", call("c2", "Edit"))),
        true,
      ),
    )
  }

  @Test fun keepsTheOpeningWordsThatRideOnTheFirstCallWithoutTheCall() {
    assertEquals(
      listOf("user:make it orange", "assistant:On it.", "done:Updated your app", "assistant:Done."),
      items(listOf(user("u1"), say("a1", "On it.", call("c1", "Write")), say("a2", "Done.")), false),
    )
  }

  @Test fun saysNothingForATurnThatOnlyLookedAround() {
    assertEquals(
      listOf("user:make it orange", "assistant:It already does that."),
      items(listOf(user("u1"), work("a1", call("c1", "Read"), call("c2", "Grep")), say("a2", "It already does that.")), false),
    )
  }

  @Test fun namesANewBuildingBlockOverTheEditsAndBothDevices() {
    assertEquals(
      listOf("user:make it orange", "done:Added a new building block | Tried it on the iPhone and Android"),
      items(
        listOf(
          user("u1"),
          work(
            "a1",
            bash("c1", "npx expo install expo-haptics"),
            call("c2", "Edit"),
            bash("c3", "adb -s emulator-5554 shell am start"),
            bash("c4", "xcrun simctl openurl booted exp://127.0.0.1:8081"),
          ),
        ),
        false,
      ),
    )
  }

  @Test fun saysWhatTheNewestTurnIsDoingWhileTheAgentWorks() {
    assertEquals(
      listOf("user:make it orange", "assistant:On it.", "working:Trying it on Android"),
      items(
        listOf(user("u1"), say("a1", "On it."), work("a2", call("c1", "Edit"), bash("c2", "conductor capture-ui --device emulator-5554"))),
        true,
      ),
    )
  }

  @Test fun showsTheWorkingLineBeforeTheFirstCall() {
    assertEquals(listOf("user:make it orange", "working:Working on your app"), items(listOf(user("u1")), true))
    assertEquals(
      listOf("user:make it orange", "assistant:On it.", "working:Working on your app"),
      items(listOf(user("u1"), say("a1", "On it.")), true),
    )
  }

  @Test fun onlyTheNewestTurnWorks() {
    assertEquals(
      listOf(
        "user:make it orange",
        "done:Updated your app",
        "assistant:Done.",
        "user:make it orange",
        "working:Working on your app",
      ),
      items(listOf(user("u1"), work("a1", call("c1", "Edit")), say("a2", "Done."), user("u2")), true),
    )
  }

  @Test fun asksForAWaitingCallInPlainWords() {
    assertEquals(
      listOf("user:make it orange", "working:Updating your app", "decision:change your app"),
      items(listOf(user("u1"), work("a1", call("c1", "Edit", extra = """"status":"pending","pending_permission":true"""))), true),
    )
  }

  @Test fun asksForASubAgentsWaitingCallNotItsParent() {
    val secret = call("s1", "mcp__argus__request_secret", extra = """"status":"pending"""")
    val agent = call("t1", "Agent", extra = """"status":"running","children":[{"kind":"tool_use","tool_call":$secret}]""")
    val decisions = SimpleTranscript.items(listOf(user("u1"), work("a1", agent)), true)
      .filterIsInstance<SimpleTranscript.Item.Decision>()
    assertEquals(listOf("s1"), decisions.map { it.call.id })
  }
}
