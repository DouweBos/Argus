import { z } from "zod";

export const DeviceToolPlatform = z.enum(["ios", "android"]);
export type DeviceToolPlatform = z.infer<typeof DeviceToolPlatform>;

/** What the Device Tools panel can do to a local simulator or Android device. */
export const DeviceToolAction = z.enum([
  "appearance",
  "text_size",
  "increase_contrast",
  "reduce_motion",
  "location",
  "clear_location",
  "permission",
  "terminate_app",
  "relaunch_app",
  "push",
  "open_url",
  "wifi",
  "mobile_data",
  "screen_reader",
  "color_filter",
  "invert_colors",
  "bold_text",
  "reduce_transparency",
  "button_shapes",
  "layout_bounds",
]);
export type DeviceToolAction = z.infer<typeof DeviceToolAction>;

export const DeviceAppearance = z.enum(["light", "dark"]);
export type DeviceAppearance = z.infer<typeof DeviceAppearance>;

export const DeviceTextSize = z.enum([
  "small",
  "default",
  "large",
  "extra_large",
]);
export type DeviceTextSize = z.infer<typeof DeviceTextSize>;

/** iOS colour filters and Android colour correction; `none` turns it off. */
export const DeviceColorFilter = z.enum([
  "none",
  "grayscale",
  "red_green",
  "green_red",
  "blue_yellow",
]);
export type DeviceColorFilter = z.infer<typeof DeviceColorFilter>;

export const DevicePermission = z.enum([
  "camera",
  "microphone",
  "photos",
  "contacts",
  "calendar",
  "location",
  "notifications",
]);
export type DevicePermission = z.infer<typeof DevicePermission>;

export const DevicePermissionChange = z.enum(["grant", "revoke", "reset"]);
export type DevicePermissionChange = z.infer<typeof DevicePermissionChange>;

/** Every field but `action` is that action's argument; the rest are ignored. */
export const DeviceToolRequest = z
  .object({
    action: DeviceToolAction,
    appearance: DeviceAppearance.optional(),
    text_size: DeviceTextSize.optional(),
    color_filter: DeviceColorFilter.optional(),
    /** The on/off actions: contrast, motion, radios and the accessibility toggles. */
    enabled: z.boolean().optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    permission: DevicePermission.optional(),
    change: DevicePermissionChange.optional(),
    /** Push: plain text becomes the alert, a JSON object is sent as is. */
    payload: z.string().min(1).max(4096).optional(),
    url: z.string().min(1).max(2048).optional(),
  })
  .superRefine((r, ctx) => {
    const need = (key: keyof typeof r) => {
      if (r[key] === undefined) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${r.action} needs ${key}`,
        });
      }
    };
    switch (r.action) {
      case "appearance":
        need("appearance");
        break;
      case "text_size":
        need("text_size");
        break;
      case "increase_contrast":
      case "reduce_motion":
      case "wifi":
      case "mobile_data":
      case "screen_reader":
      case "invert_colors":
      case "bold_text":
      case "reduce_transparency":
      case "button_shapes":
      case "layout_bounds":
        need("enabled");
        break;
      case "color_filter":
        need("color_filter");
        break;
      case "location":
        need("latitude");
        need("longitude");
        break;
      case "permission":
        need("permission");
        need("change");
        break;
      case "push":
        need("payload");
        break;
      case "open_url":
        need("url");
        break;
      default:
        break;
    }
  });
export type DeviceToolRequest = z.infer<typeof DeviceToolRequest>;

/** What the device reports now; null where the platform can't tell. */
export const DeviceToolState = z.object({
  /** The actions this device takes; the panel shows only these. */
  supported: z.array(DeviceToolAction),
  /** The permissions `permission` can change on this platform. */
  permissions: z.array(DevicePermission),
  appearance: DeviceAppearance.nullable(),
  text_size: DeviceTextSize.nullable(),
  increase_contrast: z.boolean().nullable(),
  reduce_motion: z.boolean().nullable(),
  /** Bundle id or package; null on the home screen. */
  foreground_app: z.string().nullable(),
  wifi: z.boolean().nullable(),
  mobile_data: z.boolean().nullable(),
  /** VoiceOver on iOS, TalkBack on Android. */
  screen_reader: z.boolean().nullable().optional(),
  color_filter: DeviceColorFilter.nullable().optional(),
  invert_colors: z.boolean().nullable().optional(),
  bold_text: z.boolean().nullable().optional(),
  reduce_transparency: z.boolean().nullable().optional(),
  button_shapes: z.boolean().nullable().optional(),
  /** Android's "Show layout bounds" developer option. */
  layout_bounds: z.boolean().nullable().optional(),
});
export type DeviceToolState = z.infer<typeof DeviceToolState>;
