import { FolderKanban } from 'lucide-react';
import { Link } from 'react-router-dom';
import { APP_ROUTES, PROJECT_STATUS_BADGE_VARIANTS } from '../../utils/constants.js';
import { formatDate } from '../../utils/formatters.js';

export function ProjectProgressCard({ projects, isDeveloper = false }) {
  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2 className="card__title">Project Progress</h2>
          <p className="card__subtitle">
            {isDeveloper
              ? 'Your assigned task completion across joined projects.'
              : 'Live task completion and open bug counts.'}
          </p>
        </div>
        <Link to={APP_ROUTES.PROJECTS} className="text-link text-body-sm">
          View all
        </Link>
      </div>
      <div className="card__body">
        {!projects || projects.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state__icon" aria-hidden="true">
              <FolderKanban size={20} />
            </span>
            <h3 className="empty-state__title">No projects yet</h3>
            <p className="empty-state__description">
              Projects visible to your role will appear here with live progress.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {projects.map((project) => (
              <div key={project.id} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Link to={`/projects/${project.id}`} className="text-link font-medium truncate">
                      {project.name}
                    </Link>
                    <span
                      className={`badge ${PROJECT_STATUS_BADGE_VARIANTS[project.status] ?? 'badge--neutral'}`}
                    >
                      {project.status}
                    </span>
                  </div>
                  <span className="text-caption text-tabular font-medium">
                    {project.progressPercent}% ({project.completedTasks}/{project.totalTasks} tasks)
                  </span>
                </div>
                <progress
                  className={`progress-bar progress-bar--sm ${project.progressPercent === 100 ? 'progress-bar--success' : ''}`}
                  value={project.progressPercent}
                  max="100"
                >
                  {project.progressPercent}%
                </progress>
                <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-muted">
                  <span className="text-tabular">
                    {project.openBugs} open {project.openBugs === 1 ? 'bug' : 'bugs'}
                  </span>
                  <span className="text-tabular">Due {formatDate(project.deadline)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
