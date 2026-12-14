import Foundation

/// A teammate's chat spread over days, for day dividers and runs: last year,
/// earlier this month, yesterday and today, with replies minutes apart.
extension GalleryFixtures {
  /// A local time `days` before today, in epoch milliseconds.
  static func day(_ days: Int, _ hour: Int, _ minute: Int) -> Double {
    let calendar = Calendar.current
    let today = calendar.startOfDay(for: Date())
    let day = calendar.date(byAdding: .day, value: -days, to: today) ?? today
    let time = calendar.date(bySettingHour: hour, minute: minute, second: 0, of: day) ?? day
    return time.timeIntervalSince1970 * 1000
  }

  private static func said(_ id: String, _ role: String, _ at: Double, _ text: String) -> [String: Any] {
    ["id": id, "role": role, "text_blocks": [text], "tool_calls": [], "timestamp": at]
  }

  static var daysChat: [[String: Any]] {
    [
      said("y0", "user", day(400, 9, 12), "Can you keep an eye on the disk every night?"),
      said("y1", "assistant", day(400, 9, 13), "Yes. I'll sweep it at 2 AM and tell you what's taking space."),
      said("y2", "assistant", day(400, 9, 15), "I won't delete anything without asking first."),
      [
        "id": "s0", "role": "user", "text_blocks": ["Nightly disk sweep finished"], "tool_calls": [],
        "timestamp": day(9, 2, 0),
        "duty_run": [
          "automation_id": "disk-sweep", "automation_name": "Nightly disk sweep", "run_id": "run-9", "status": "succeeded",
        ],
      ],
      said("s1", "assistant", day(9, 2, 1), "The disk is at **749 GB used (85%)**, with 134 GB free."),
      said("s2", "assistant", day(9, 2, 3), "Three proposals are open, 45.4 GB in total. Want me to apply them?"),
      said("s3", "user", day(9, 8, 40), "Apply the two build-output ones, leave the mise one."),
      said("s4", "assistant", day(9, 8, 41), "Done: 41.8 GB back. The mise proposal stays open."),
      said("t0", "assistant", day(1, 2, 0), "Free space is down to 111 GB (88% used), 23 GB less than last night."),
      said("t1", "user", day(1, 9, 30), "What took it?"),
      said("t2", "assistant", day(1, 9, 31), "About 15 GB is a staged macOS update; the rest is build output."),
      said("t3", "assistant", day(1, 9, 48), "Installing or cancelling the update frees its snapshots. That one's yours to do."),
      said("n0", "user", day(0, 10, 2), "Installed it. How much is free now?"),
      [
        "id": "n1", "role": "assistant", "text_blocks": [], "timestamp": day(0, 10, 3),
        "tool_calls": [call("c1", "Bash", ["command": "df -h /"], output: "/dev/disk3s1  926Gi  760Gi  166Gi  83%")],
      ],
      said("n2", "assistant", day(0, 10, 4), "166 GB free, 83% used: the update's snapshots are gone."),
      said("n3", "assistant", day(0, 10, 6), "That's back above where the first sweep started."),
    ]
  }

  static var daysGuestChat: [[String: Any]] {
    var guest = said("g0", "user", day(0, 10, 20), "Can the sweep skip my Downloads folder?")
    guest["author"] = "Sam Rivera"
    return daysChat + [
      guest,
      said("g1", "assistant", day(0, 10, 21), "Yes, Sam. Downloads is off the sweep from tonight."),
    ]
  }
}
