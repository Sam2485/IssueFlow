import { ListTodo } from 'lucide-react';
import { Link } from 'react-router-dom';
import { TASK_PRIORITY_CLASSES, TASK_STATUS_BADGE_VARIANTS } from '../../utils/constants.js';
import { formatDate } from '../../utils/formatters.js';
import { getUserInitials } from '../../utils/validators.js';

export function TaskTable({
  tasks,
  showProjectColumn = true,
  emptyTitle = 'No tasks found',
  emptyDescription = 'Try adjusting your filters or create a new task.',
}) {
  if (!tasks || tasks.length === 0) {
    return (
      <div className="empty-state">
        <span className="empty-state__icon" aria-hidden="true">
          <ListTodo size={22} />
        </span>
        <h2 className="empty-state__title">{emptyTitle}</h2>
        <p className="empty-state__description">{emptyDescription}</p>
      </div>
    );
  }

  return (
    <div className="table-wrapper">
      <table className="table">
        <thead>
          <tr>
            <th>Task</th>
            {showProjectColumn && <th>Project</th>}
            <th>Status</th>
            <th>Priority</th>
            <th>Assignee</th>
            <th>Deadline</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id}>
              <td>
                <Link to={`/tasks/${task.id}`} className="text-link font-medium">
                  {task.title}
                </Link>
              </td>
              {showProjectColumn && (
                <td className="text-secondary">
                  {task.project?.id ? (
                    <Link to={`/projects/${task.project.id}`} className="text-link">
                      {task.project.name}
                    </Link>
                  ) : (
                    '—'
                  )}
                </td>
              )}
              <td>
                <span
                  className={`badge ${TASK_STATUS_BADGE_VARIANTS[task.status] ?? 'badge--neutral'}`}
                >
                  <span className="badge__dot" />
                  {task.status}
                </span>
              </td>
              <td>
                <span
                  className={`priority-indicator ${TASK_PRIORITY_CLASSES[task.priority] ?? ''}`}
                >
                  {task.priority}
                </span>
              </td>
              <td>
                {task.assignee ? (
                  <div className="flex items-center gap-2">
                    <span className="avatar avatar--sm" aria-hidden="true">
                      {getUserInitials(task.assignee.name)}
                    </span>
                    <span className="text-body-sm truncate">{task.assignee.name}</span>
                  </div>
                ) : (
                  <span className="text-caption">Unassigned</span>
                )}
              </td>
              <td
                className={`text-caption text-tabular ${task.isOverdue ? 'text-danger font-medium' : ''}`}
              >
                {formatDate(task.deadline)}
                {task.isOverdue && ' (Overdue)'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
