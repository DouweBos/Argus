import {
  DEVICE_COLOR_FILTER_LABELS,
  DEVICE_COLOR_FILTERS,
  DEVICE_TEXT_SIZE_LABELS,
  DEVICE_TEXT_SIZES,
  deviceReduceMotionDetail,
  deviceScreenReaderLabel,
  type DeviceColorFilter,
  type DeviceToolAction,
} from "@argus/client-core";
import { SegmentedControl } from "../SegmentedControl/SegmentedControl";
import { Select } from "../Select/Select";
import { SettingsGroup, SettingsRow } from "../SettingsGroup/SettingsGroup";
import { ToolToggle, type DeviceToolsContext } from "./parts";

const ACTIONS: DeviceToolAction[] = [
  "screen_reader",
  "text_size",
  "bold_text",
  "increase_contrast",
  "reduce_motion",
  "reduce_transparency",
  "button_shapes",
  "invert_colors",
  "color_filter",
];

/** Screen reader, text, contrast, motion and colour, plus Android's layout bounds. */
export function DeviceToolsAccessibility({ ctx }: { ctx: DeviceToolsContext }) {
  const { state, supports, platform, act } = ctx;

  return (
    <>
      {ACTIONS.some(supports) && (
        <SettingsGroup title="Accessibility">
          {supports("screen_reader") && (
            <ToolToggle
              action="screen_reader"
              ctx={ctx}
              title={deviceScreenReaderLabel(platform)}
              value={state.screen_reader}
            />
          )}
          {supports("text_size") && (
            <SettingsRow
              stacked
              control={
                <SegmentedControl
                  aria-label="Text size"
                  options={DEVICE_TEXT_SIZES.map((value) => ({
                    value,
                    label: DEVICE_TEXT_SIZE_LABELS[value],
                  }))}
                  value={state.text_size ?? "default"}
                  onChange={(text_size) =>
                    act({ action: "text_size", text_size })
                  }
                />
              }
              title="Text size"
            />
          )}
          {supports("bold_text") && (
            <ToolToggle
              action="bold_text"
              ctx={ctx}
              title="Bold text"
              value={state.bold_text}
            />
          )}
          {supports("increase_contrast") && (
            <ToolToggle
              action="increase_contrast"
              ctx={ctx}
              title="Increase contrast"
              value={state.increase_contrast}
            />
          )}
          {supports("reduce_motion") && (
            <ToolToggle
              action="reduce_motion"
              ctx={ctx}
              description={deviceReduceMotionDetail(platform)}
              title="Reduce motion"
              value={state.reduce_motion}
            />
          )}
          {supports("reduce_transparency") && (
            <ToolToggle
              action="reduce_transparency"
              ctx={ctx}
              title="Reduce transparency"
              value={state.reduce_transparency}
            />
          )}
          {supports("button_shapes") && (
            <ToolToggle
              action="button_shapes"
              ctx={ctx}
              title="Button shapes"
              value={state.button_shapes}
            />
          )}
          {supports("invert_colors") && (
            <ToolToggle
              action="invert_colors"
              ctx={ctx}
              title="Smart invert"
              value={state.invert_colors}
            />
          )}
          {supports("color_filter") && (
            <SettingsRow
              stacked
              control={
                <Select
                  aria-label="Color filter"
                  value={state.color_filter ?? "none"}
                  onChange={(e) =>
                    act({
                      action: "color_filter",
                      color_filter: e.target.value as DeviceColorFilter,
                    })
                  }
                >
                  {DEVICE_COLOR_FILTERS.map((filter) => (
                    <option key={filter} value={filter}>
                      {DEVICE_COLOR_FILTER_LABELS[filter]}
                    </option>
                  ))}
                </Select>
              }
              title="Color filter"
            />
          )}
        </SettingsGroup>
      )}
      {supports("layout_bounds") && (
        <SettingsGroup title="Debugging">
          <ToolToggle
            action="layout_bounds"
            ctx={ctx}
            description="Outlines every view's bounds and margins."
            title="Show layout bounds"
            value={state.layout_bounds}
          />
        </SettingsGroup>
      )}
    </>
  );
}
