import { CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { APP_ROUTES, TASK_PRIORITY_CLASSES } from '../../utils/constants.js';
import { formatDate } from '../../utils/formatters.js';

export function OverdueTasksCard({ tasks, totalOverdue }) {
  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2 className="card__title">Overdue Tasks</h2>
          <p className="card__subtitle">Incomplete tasks past their deadline, soonest first.</p>
        </div>
        <Link to={APP_ROUTES.TASKS} className="text-link text-body-sm">
          {totalOverdue > 0 ? `View tasks (${totalOverdue})` : 'View tasks'}
        </Link>
      </div>
      <div className="card__body">
        {!tasks || tasks.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state__icon" aria-hidden="true">
              <CheckCircle2 size={20} />
            </span>
            <h3 className="empty-state__title">No overdue tasks</h3>
            <p className="empty-state__description">
              Everything within your scope is currently on track.
            </p>
          </div>
        ) : (
          <div className="table-wrapper">
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>Task</th>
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
                      {task.project?.name && (
                        <div className="text-caption text-muted">{task.project.name}</div>
                      )}
                    </td>
                    <td>
                      <span
                        className={`priority-indicator ${TASK_PRIORITY_CLASSES[task.priority] ?? ''}`}
                      >
                        {task.priority}
                      </span>
                    </td>
                    <td className="text-secondary text-body-sm">
                      {task.assignee?.name ?? 'Unassigned'}
                    </td>
                    <td className="text-caption text-tabular text-danger font-medium">
                      {formatDate(task.deadline)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
