import { Calendar } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getAllowedNextTaskStatuses, TASK_PRIORITY_CLASSES } from '../../utils/constants.js';
import { formatDate } from '../../utils/formatters.js';
import { getUserInitials } from '../../utils/validators.js';

export function KanbanCard({
  task,
  userRole,
  canMove,
  isArchived,
  isDragging,
  isDropTarget,
  isBusy,
  onDragStart,
  onDragEnd,
  onDragOverCard,
  onDropOnCard,
  onStatusSelect,
}) {
  const draggable = canMove && !isArchived && !isBusy;
  const allowedNextStatuses =
    canMove && !isArchived ? getAllowedNextTaskStatuses(task.status, userRole) : [];

  const cardClasses = [
    'kanban-card',
    !draggable ? 'kanban-card--locked' : '',
    isDragging ? 'kanban-card--dragging' : '',
    isDropTarget ? 'kanban-card--drop-target' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article
      className={cardClasses}
      draggable={draggable}
      data-task-id={task.id}
      onDragStart={(e) => {
        if (!draggable) {
          e.preventDefault();
          return;
        }
        onDragStart(e, task);
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => onDragOverCard(e, task)}
      onDrop={(e) => onDropOnCard(e, task)}
    >
      <Link to={`/tasks/${task.id}`} className="kanban-card__title">
        {task.title}
      </Link>

      <div className="kanban-card__meta">
        <span className={`priority-indicator ${TASK_PRIORITY_CLASSES[task.priority] ?? ''}`}>
          {task.priority}
        </span>

        {task.deadline && (
          <span
            className={`inline-flex items-center gap-1 text-caption text-tabular ${
              task.isOverdue ? 'text-danger font-medium' : ''
            }`}
          >
            <Calendar size={12} aria-hidden="true" />
            {formatDate(task.deadline)}
          </span>
        )}
      </div>

      <div className="kanban-card__footer">
        {task.assignee ? (
          <div className="flex items-center gap-2 min-w-0">
            <span className="avatar avatar--sm" aria-hidden="true">
              {getUserInitials(task.assignee.name)}
            </span>
            <span className="text-caption truncate">{task.assignee.name}</span>
          </div>
        ) : (
          <span className="text-caption">Unassigned</span>
        )}

        {allowedNextStatuses.length > 0 && (
          <div className="kanban-card__actions">
            <select
              className="select select--sm"
              aria-label={`Move ${task.title} to status`}
              value=""
              disabled={isBusy}
              onChange={(e) => {
                const nextStatus = e.target.value;
                if (nextStatus) {
                  onStatusSelect(task, nextStatus);
                }
              }}
            >
              <option value="">Move...</option>
              {allowedNextStatuses.map((statusOption) => (
                <option key={statusOption} value={statusOption}>
                  {statusOption}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </article>
  );
}
