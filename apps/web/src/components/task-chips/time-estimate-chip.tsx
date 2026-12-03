import { Timer } from "lucide-react";
import { useTranslation } from "react-i18next";
import TaskTimeEstimatePopover from "@/components/task/task-time-estimate-popover";
import { cn } from "@/lib/cn";
import { formatTimeEstimate } from "@/lib/time-estimate";
import type Task from "@/types/task";
import { stopCardEvents } from "./stop-card-events";
import { taskChipClass } from "./task-chip-class";

type TimeEstimateChipProps = {
  task: Task;
};

export function TimeEstimateChip({ task }: TimeEstimateChipProps) {
  const { t } = useTranslation();
  if (task.timeEstimate == null) return null;

  return (
    <TaskTimeEstimatePopover task={task}>
      <button
        type="button"
        title={t("tasks:properties.timeEstimate")}
        className={cn(taskChipClass)}
        {...stopCardEvents}
      >
        <Timer className="text-chip-icon" />
        {formatTimeEstimate(task.timeEstimate)}
      </button>
    </TaskTimeEstimatePopover>
  );
}
