package dev.houwert.argus.ui.composer

/** An input affordance the host can't tell apart from a plain send, reported so the app shell can count it. */
enum class ChatInputAffordance(val rawValue: String) {
  SlashCommand("slash_command"),
  Mention("mention"),
  ImagePaste("image_paste"),
  ImageDrop("image_drop"),
  ImageAttach("image_attach"),
  FileMention("file_mention"),
  /** A non-image file was picked from the attach button. */
  FileAttach("file_attach"),
  /** An attach (picked, dropped or pasted) that added at least one video. */
  VideoAttach("video_attach"),
  PermissionCycle("permission_cycle"),
  InterruptShortcut("interrupt_shortcut"),
  /** A suggested reply filled the input, by tap or Tab. */
  FollowUp("follow_up"),
  /** A side question's answer sent into the chat. */
  SideAnswerSent("side_answer_sent"),
  /** A start composer's runner was picked. */
  RunnerPicked("runner_picked"),
  /** A model was picked from the model picker's search results. */
  ModelSearch("model_search"),
  /** The composer's ⋮ menu was opened. */
  OverflowMenu("overflow_menu"),
  /** Dictated words landed in the draft, from the mic button. */
  Dictation("dictation"),
  /** Dictated words landed in the draft, from a hold-to-talk key. */
  DictationShortcut("dictation_shortcut"),
  /** Voice mode was turned on. */
  VoiceMode("voice_mode"),
  /** A prompt was sent by pausing after speaking it, in voice mode. */
  VoiceSend("voice_send"),
  /** A permission prompt was answered aloud, in voice mode. */
  VoiceAnswer("voice_answer"),
  /** `/usage-limits` opened the composer's limits panel. */
  UsageLimits("usage_limits"),
}
