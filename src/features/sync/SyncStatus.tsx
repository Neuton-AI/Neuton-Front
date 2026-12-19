import type React from "react";
import { useRef } from "react";
import { MOTION_EXIT_MS } from "@/lib/motion";
import { usePresence } from "@/lib/usePresence";
import { SyncPopup } from "./SyncPopup";
import { useSyncStatus } from "./SyncStatus.module";
import { SyncConflicts } from "./SyncConflicts";

export const SyncStatus: React.FC = () => {
  const status = useSyncStatus();
  const { rendered, finishExit } = usePresence(
    status !== null,
    MOTION_EXIT_MS.syncPopup,
  );
  const lastStatus = useRef(status);
  if (status) lastStatus.current = status;
  const shown = status ?? lastStatus.current;
  // Mark exit immediately when the status disappears, and show a returning
  // status as active right away instead of waiting for the presence effect.
  const exitingNow = status === null;
  return (
    <>
      <SyncConflicts />
      {rendered && shown ? (
        <SyncPopup
          {...shown}
          exiting={exitingNow}
          onExitEnd={finishExit}
        />
      ) : null}
    </>
  );
};
