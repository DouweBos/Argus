/// An input affordance the host can't tell apart from a plain send — what the
/// chat input reports so the app shell can count it.
public enum ChatInputAffordance: String, Sendable {
  case slashCommand = "slash_command"
  case mention
  case imagePaste = "image_paste"
  case imageDrop = "image_drop"
  case imageAttach = "image_attach"
  /// A message went out with pins or boxes drawn on an attached image.
  case imageAnnotated = "image_annotated"
  /// A non-image file was picked from the attach button.
  case fileAttach = "file_attach"
  /// Non-image files were dropped on the composer or the chat.
  case fileDrop = "file_drop"
  /// Files copied in Finder were pasted into the composer.
  case filePaste = "file_paste"
  /// A video was attached, by any route; it shows as a video thumbnail.
  case videoAttach = "video_attach"
  /// A video thumbnail was opened in the image viewer.
  case videoOpened = "video_opened"
  case permissionCycle = "permission_cycle"
  case interruptShortcut = "interrupt_shortcut"
  /// A suggested reply filled the input, by tap, click or Tab.
  case followUp = "follow_up"
  /// A side question's answer sent into the chat.
  case sideAnswerSent = "side_answer_sent"
  /// A start composer's runner was picked.
  case runnerPicked = "runner_picked"
  /// A model or runner was picked from the model picker's search.
  case modelSearch = "model_search"
  /// The composer's ⋮ menu was opened.
  case overflowMenu = "overflow_menu"
  /// Dictated words landed in the draft, from the mic button.
  case dictation
  /// Dictated words landed in the draft, from the Mac's hold-to-talk key.
  case dictationShortcut = "dictation_shortcut"
  /// Voice mode was turned on.
  case voiceMode = "voice_mode"
  /// A prompt was sent by pausing after speaking it, in voice mode.
  case voiceSend = "voice_send"
  /// A permission prompt was answered aloud, in voice mode.
  case voiceAnswer = "voice_answer"
  /// `/usage-limits` opened the composer's limits panel.
  case usageLimits = "usage_limits"
  /// Picked elements were sent, none with a note.
  case pickedElements = "picked_elements"
  /// Picked elements were sent, at least one with a note.
  case pickedElementsNoted = "picked_elements_noted"
}
