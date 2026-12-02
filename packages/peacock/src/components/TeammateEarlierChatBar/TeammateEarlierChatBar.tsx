import { HistoryIcon } from "../../icons/Icons";
import styles from "./TeammateEarlierChatBar.module.css";

export interface TeammateEarlierChatBarProps {
  onShow: () => void;
}

/** Above a chat that started fresh: the earlier one is a click away. */
export function TeammateEarlierChatBar({
  onShow,
}: TeammateEarlierChatBarProps) {
  return (
    <button className={styles.bar} type="button" onClick={onShow}>
      <HistoryIcon size={11} />
      Picked up from memory. Show the earlier chat
    </button>
  );
}
