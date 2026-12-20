import { useCallback, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { updateTaskStatusRequest } from '../../services/task.service.js';
import { getAllowedNextTaskStatuses, ROLES, TASK_STATUS_VALUES } from '../../utils/constants.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { KanbanColumn } from './KanbanColumn.jsx';

function sortTasksByPosition(list) {
  return [...list].sort((a, b) => {
    const posDiff = (a.position ?? 0) - (b.position ?? 0);
    if (posDiff !== 0) {
      return posDiff;
    }
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  });
}

function computeOptimisticMove(allTasks, movedTaskId, targetStatus, targetIndex) {
  const movedTask = allTasks.find((t) => t.id === movedTaskId);
  if (!movedTask) {
    return allTasks;
  }

  const sourceStatus = movedTask.status;
  const remaining = allTasks.filter((t) => t.id !== movedTaskId);

  const targetColumn = sortTasksByPosition(remaining.filter((t) => t.status === targetStatus));
  const clampedIdx = Math.max(0, Math.min(targetIndex, targetColumn.length));
  const updatedMoved = { ...movedTask, status: targetStatus };
  targetColumn.splice(clampedIdx, 0, updatedMoved);

  const updatedPositions = new Map();
  targetColumn.forEach((item, idx) => {
    updatedPositions.set(item.id, { status: targetStatus, position: idx });
  });

  if (sourceStatus !== targetStatus) {
    const sourceColumn = sortTasksByPosition(remaining.filter((t) => t.status === sourceStatus));
    sourceColumn.forEach((item, idx) => {
      updatedPositions.set(item.id, { status: sourceStatus, position: idx });
    });
  }

  return allTasks.map((t) => {
    const patch = updatedPositions.get(t.id);
    return patch ? { ...t, ...patch } : t;
  });
}

export function KanbanBoard({
  tasks,
  onTasksChange,
  user,
  projectManagerId,
  isArchived,
  isFiltered = false,
  onMoveSuccess,
}) {
  const [draggedTask, setDraggedTask] = useState(null);
  const [dragOverColumn, setDragOverColumn] = useState(null);
  const [dropTargetTaskId, setDropTargetTaskId] = useState(null);
  const [pendingTaskId, setPendingTaskId] = useState(null);
  const [moveError, setMoveError] = useState(null);

  const canMoveTask = useCallback(
    (task) => {
      if (!user || isArchived) {
        return false;
      }
      if (user.role === ROLES.ADMIN) {
        return true;
      }
      if (user.role === ROLES.PROJECT_MANAGER) {
        const managerId = task.project?.manager ?? projectManagerId;
        return managerId === user.id;
      }
      if (user.role === ROLES.DEVELOPER) {
        return task.assignee?.id === user.id;
      }
      return false;
    },
    [user, projectManagerId, isArchived],
  );

  const isTransitionAllowed = useCallback(
    (task, targetStatus) => {
      if (!task || !canMoveTask(task)) {
        return false;
      }
      if (task.status === targetStatus) {
        return true;
      }
      return getAllowedNextTaskStatuses(task.status, user?.role).includes(targetStatus);
    },
    [canMoveTask, user?.role],
  );

  const columns = useMemo(() => {
    const grouped = {};
    for (const status of TASK_STATUS_VALUES) {
      grouped[status] = sortTasksByPosition(tasks.filter((t) => t.status === status));
    }
    return grouped;
  }, [tasks]);

  function clearDragState() {
    setDraggedTask(null);
    setDragOverColumn(null);
    setDropTargetTaskId(null);
  }

  async function executeMove(task, targetStatus, targetIndex) {
    if (!task) {
      return;
    }

    if (isArchived) {
      setMoveError('This project is archived and read-only.');
      return;
    }

    if (!canMoveTask(task)) {
      setMoveError('You do not have permission to move this task.');
      return;
    }

    if (task.status !== targetStatus && !isTransitionAllowed(task, targetStatus)) {
      setMoveError(
        `Your role is not permitted to move "${task.title}" from ${task.status} to ${targetStatus}.`,
      );
      return;
    }

    if (task.status === targetStatus && isFiltered) {
      setMoveError('Clear active filters to reorder cards within a column.');
      return;
    }

    if (task.status === targetStatus && task.position === targetIndex) {
      return;
    }

    const previousSnapshot = tasks;
    const optimistic = computeOptimisticMove(tasks, task.id, targetStatus, targetIndex);
    setMoveError(null);
    setPendingTaskId(task.id);
    onTasksChange(optimistic);

    try {
      // Strictly use the dedicated status/workflow endpoint (PATCH /api/v1/tasks/:id/status).
      // While filters are active, omit `position` so the backend appends safely instead of
      // overwriting global DB ordering with a filtered-subset index.
      const payload = isFiltered
        ? { status: targetStatus }
        : { status: targetStatus, position: targetIndex };
      const updated = await updateTaskStatusRequest(task.id, payload);

      const synced = optimistic.map((item) =>
        item.id === updated.id ? { ...item, ...updated } : item,
      );
      onTasksChange(synced);
      onMoveSuccess?.(updated);
    } catch (err) {
      // Roll back optimistic move cleanly on API failure or rejection.
      onTasksChange(previousSnapshot);
      const parsed = extractApiError(err, 'Failed to move task. Changes were reverted.');
      setMoveError(parsed.message);
    } finally {
      setPendingTaskId(null);
    }
  }

  function handleDragStart(event, task) {
    setMoveError(null);
    setDraggedTask(task);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', task.id);
  }

  function handleDragEnd() {
    clearDragState();
  }

  function handleDragOverColumn(event, status) {
    if (!draggedTask) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = isTransitionAllowed(draggedTask, status) ? 'move' : 'none';
    if (dragOverColumn !== status) {
      setDragOverColumn(status);
    }
  }

  function handleDragLeaveColumn(event, status) {
    if (!event.currentTarget.contains(event.relatedTarget) && dragOverColumn === status) {
      setDragOverColumn(null);
    }
  }

  function handleDragOverCard(event, targetTask) {
    if (!draggedTask || draggedTask.id === targetTask.id) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setDragOverColumn(targetTask.status);
    setDropTargetTaskId(targetTask.id);
  }

  function handleDropOnCard(event, targetTask) {
    event.preventDefault();
    event.stopPropagation();

    const taskId = draggedTask?.id ?? event.dataTransfer.getData('text/plain');
    const sourceTask = draggedTask ?? tasks.find((t) => t.id === taskId);
    const targetColumnTasks = columns[targetTask.status] ?? [];
    const targetIndex = targetColumnTasks.findIndex((t) => t.id === targetTask.id);

    clearDragState();

    if (!sourceTask || sourceTask.id === targetTask.id || targetIndex < 0) {
      return;
    }

    executeMove(sourceTask, targetTask.status, targetIndex);
  }

  function handleDropOnColumn(event, targetStatus) {
    event.preventDefault();

    const taskId = draggedTask?.id ?? event.dataTransfer.getData('text/plain');
    const sourceTask = draggedTask ?? tasks.find((t) => t.id === taskId);
    const targetColumnTasks = (columns[targetStatus] ?? []).filter((t) => t.id !== taskId);
    const targetIndex = targetColumnTasks.length;

    clearDragState();

    if (!sourceTask) {
      return;
    }

    executeMove(sourceTask, targetStatus, targetIndex);
  }

  function handleStatusSelect(task, nextStatus) {
    const targetColumnTasks = columns[nextStatus] ?? [];
    executeMove(task, nextStatus, targetColumnTasks.length);
  }

  return (
    <div className="flex flex-col gap-4">
      {moveError && (
        <div className="alert alert--error" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{moveError}</div>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => setMoveError(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="kanban-board" role="region" aria-label="Kanban board">
        {TASK_STATUS_VALUES.map((status) => (
          <KanbanColumn
            key={status}
            status={status}
            tasks={columns[status]}
            userRole={user?.role}
            canMoveTask={canMoveTask}
            isArchived={isArchived}
            draggedTaskId={draggedTask?.id ?? null}
            dropTargetTaskId={dropTargetTaskId}
            isDragOver={dragOverColumn === status}
            isDragInvalid={Boolean(draggedTask && !isTransitionAllowed(draggedTask, status))}
            pendingTaskId={pendingTaskId}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragOverColumn={handleDragOverColumn}
            onDragLeaveColumn={handleDragLeaveColumn}
            onDropOnColumn={handleDropOnColumn}
            onDragOverCard={handleDragOverCard}
            onDropOnCard={handleDropOnCard}
            onStatusSelect={handleStatusSelect}
          />
        ))}
      </div>
    </div>
  );
}
