import { CloseIcon } from "../../icons/Icons";
import { FlatIconButton } from "../FlatIconButton/FlatIconButton";
import styles from "./DeviceToolsDrawer.module.css";
import {
  DeviceToolsPanel,
  type DeviceToolsPanelProps,
} from "./DeviceToolsPanel";

export interface DeviceToolsDrawerProps extends DeviceToolsPanelProps {
  onClose: () => void;
}

/** Device Tools docked beside a device's screen: a titled, scrolling column. */
export function DeviceToolsDrawer({
  onClose,
  ...panel
}: DeviceToolsDrawerProps) {
  return (
    <aside aria-label="Device Tools" className={styles.drawer}>
      <header className={styles.head}>
        <h2 className={styles.title}>Device Tools</h2>
        <FlatIconButton
          icon={<CloseIcon size={11} />}
          label="Close Device Tools"
          size="sm"
          onClick={onClose}
        />
      </header>
      <div className={styles.body}>
        <DeviceToolsPanel {...panel} />
      </div>
    </aside>
  );
}
