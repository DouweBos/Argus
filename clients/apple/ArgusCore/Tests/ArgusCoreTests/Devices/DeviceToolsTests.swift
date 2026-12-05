import ArgusKit
import Testing

@testable import ArgusCore

struct DeviceToolsTests {
  @Test func parsesCustomCoordinates() {
    #expect(DeviceLocationPreset.parse("52.37, 4.89")! == (52.37, 4.89))
    #expect(DeviceLocationPreset.parse("-33.86 151.2")! == (-33.86, 151.2))
    #expect(DeviceLocationPreset.parse("91, 0") == nil)
    #expect(DeviceLocationPreset.parse("1, 181") == nil)
    #expect(DeviceLocationPreset.parse("Amsterdam") == nil)
  }

  @Test func noticesForActionsWithoutVisibleState() {
    #expect(DeviceToolsModel.notice(for: .init(action: .push, payload: "hi")) == "Notification sent")
    #expect(
      DeviceToolsModel.notice(for: .init(action: .permission, permission: .camera, change: .revoke))
        == "Permission revoked")
    #expect(DeviceToolsModel.notice(for: .init(action: .appearance, appearance: .dark)) == nil)
  }

  @Test func accessibilityLabelsFollowThePlatform() {
    #expect(DeviceToolLabels.screenReader(.ios) == "VoiceOver")
    #expect(DeviceToolLabels.screenReader(.android) == "TalkBack")
    #expect(DeviceToolLabels.reduceMotionDetail(.ios) == nil)
    #expect(DeviceToolLabels.colorFilter(.redGreen) == "Red/Green (Protanopia)")
    #expect(DeviceToolLabels.colorFilters.first == ArgusProtocol.DeviceColorFilter.none)
  }

  @Test func iosToolsNeedAHostWithSimulators() {
    var linux = ArgusProtocol.HostFeatures.mac
    linux.platform = "linux"
    linux.iosSimulators = false
    #expect(DeviceToolsModel.available(.android, linux))
    #expect(!DeviceToolsModel.available(.ios, linux))
    #expect(DeviceToolsModel.available(.ios, .mac))
  }
}
