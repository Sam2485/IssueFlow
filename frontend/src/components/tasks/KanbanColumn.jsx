import { TASK_STATUS_BADGE_VARIANTS } from '../../utils/constants.js';
import { KanbanCard } from './KanbanCard.jsx';

export function KanbanColumn({
  status,
  tasks,
  userRole,
  canMoveTask,
  isArchived,
  draggedTaskId,
  dropTargetTaskId,
  isDragOver,
  isDragInvalid,
  pendingTaskId,
  onDragStart,
  onDragEnd,
  onDragOverColumn,
  onDragLeaveColumn,
  onDropOnColumn,
  onDragOverCard,
  onDropOnCard,
  onStatusSelect,
}) {
  const columnClasses = [
    'kanban-column',
    isDragOver ? (isDragInvalid ? 'kanban-column--drag-invalid' : 'kanban-column--drag-over') : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      className={columnClasses}
      aria-label={`${status} column`}
      data-status={status}
      onDragOver={(e) => onDragOverColumn(e, status)}
      onDragLeave={(e) => onDragLeaveColumn(e, status)}
      onDrop={(e) => onDropOnColumn(e, status)}
    >
      <div className="kanban-column__header">
        <div className="kanban-column__title-group">
          <span className={`badge ${TASK_STATUS_BADGE_VARIANTS[status] ?? 'badge--neutral'}`}>
            <span className="badge__dot" />
            {status}
          </span>
        </div>
        <span className="kanban-column__count" aria-label={`${tasks.length} tasks`}>
          {tasks.length}
        </span>
      </div>

      <div className="kanban-column__body">
        {tasks.length === 0 ? (
          <div className="kanban-column__empty">No tasks in {status}</div>
        ) : (
          tasks.map((task) => (
            <KanbanCard
              key={task.id}
              task={task}
              userRole={userRole}
              canMove={canMoveTask(task)}
              isArchived={isArchived}
              isDragging={draggedTaskId === task.id}
              isDropTarget={dropTargetTaskId === task.id}
              isBusy={pendingTaskId === task.id}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragOverCard={onDragOverCard}
              onDropOnCard={onDropOnCard}
              onStatusSelect={onStatusSelect}
            />
          ))
        )}
      </div>
    </section>
  );
}
