import type { ProjectFolderIcon } from "@argus/remote-protocol";
import type { ComponentType } from "react";
import {
  BoltIcon,
  BookIcon,
  BracketsIcon,
  BriefcaseIcon,
  FlaskIcon,
  GlobeIcon,
  HeartIcon,
  HouseIcon,
  type IconProps,
  PaintbrushIcon,
  ServerIcon,
  SmartphoneIcon,
  StarIcon,
} from "../../icons/Icons";

/** In the order the picker offers them, as ArgusUI's and `:ui`'s twins. */
export const FOLDER_ICONS: ProjectFolderIcon[] = [
  "briefcase",
  "house",
  "flask",
  "star",
  "globe",
  "phone",
  "server",
  "book",
  "code",
  "heart",
  "bolt",
  "paintbrush",
];

const ICONS: Record<ProjectFolderIcon, ComponentType<IconProps>> = {
  bolt: BoltIcon,
  book: BookIcon,
  briefcase: BriefcaseIcon,
  code: BracketsIcon,
  flask: FlaskIcon,
  globe: GlobeIcon,
  heart: HeartIcon,
  house: HouseIcon,
  paintbrush: PaintbrushIcon,
  phone: SmartphoneIcon,
  server: ServerIcon,
  star: StarIcon,
};

export const FOLDER_ICON_LABELS: Record<ProjectFolderIcon, string> = {
  bolt: "Bolt",
  book: "Book",
  briefcase: "Briefcase",
  code: "Code",
  flask: "Flask",
  globe: "Globe",
  heart: "Heart",
  house: "House",
  paintbrush: "Paintbrush",
  phone: "Phone",
  server: "Server",
  star: "Star",
};

/** A folder icon key's glyph; unknown keys from a newer host get none. */
export function folderIconComponent(
  icon: string | null | undefined,
): ComponentType<IconProps> | undefined {
  return icon ? ICONS[icon as ProjectFolderIcon] : undefined;
}
