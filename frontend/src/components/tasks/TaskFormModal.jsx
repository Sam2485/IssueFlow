import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { getProjectByIdRequest, listProjectsRequest } from '../../services/project.service.js';
import { TASK_PRIORITIES, TASK_PRIORITY_VALUES } from '../../utils/constants.js';
import { validateTaskForm } from '../../utils/validators.js';
import { Modal } from '../common/Modal.jsx';

function toDateInputValue(value) {
  if (!value) {
    return '';
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

function buildAssignableUsers(project) {
  if (!project) {
    return [];
  }
  const map = new Map();
  if (project.manager?.id) {
    map.set(project.manager.id, project.manager);
  }
  for (const member of project.members ?? []) {
    if (member?.id) {
      map.set(member.id, member);
    }
  }
  return [...map.values()];
}

export function TaskFormModal({
  isOpen,
  mode = 'create',
  task = null,
  fixedProject = null,
  onClose,
  onSubmit,
}) {
  const isEdit = mode === 'edit';

  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState(TASK_PRIORITIES.MEDIUM);
  const [assignee, setAssignee] = useState('');
  const [deadline, setDeadline] = useState('');
  const [projectOptions, setProjectOptions] = useState([]);
  const [assigneeOptions, setAssigneeOptions] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const initialProjectId = fixedProject?.id ?? task?.project?.id ?? '';
    setProjectId(initialProjectId);
    setTitle(isEdit && task ? task.title : '');
    setDescription(isEdit && task ? (task.description ?? '') : '');
    setPriority(isEdit && task ? task.priority : TASK_PRIORITIES.MEDIUM);
    setAssignee(isEdit && task?.assignee?.id ? task.assignee.id : '');
    setDeadline(isEdit && task ? toDateInputValue(task.deadline) : '');
    setFieldErrors({});
    setSubmitError(null);
  }, [isOpen, isEdit, task, fixedProject]);

  useEffect(() => {
    if (!isOpen || fixedProject || isEdit) {
      return undefined;
    }
    const controller = new AbortController();
    listProjectsRequest({ limit: 100 }, { signal: controller.signal })
      .then((res) => {
        setProjectOptions(res.projects.filter((p) => p.status !== 'Archived'));
      })
      .catch(() => {});

    return () => controller.abort();
  }, [isOpen, fixedProject, isEdit]);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    if (fixedProject) {
      setAssigneeOptions(buildAssignableUsers(fixedProject));
      return undefined;
    }
    if (!projectId) {
      setAssigneeOptions([]);
      return undefined;
    }
    const controller = new AbortController();
    getProjectByIdRequest(projectId, { signal: controller.signal })
      .then((proj) => setAssigneeOptions(buildAssignableUsers(proj)))
      .catch(() => setAssigneeOptions([]));

    return () => controller.abort();
  }, [isOpen, fixedProject, projectId]);

  async function handleSubmit(event) {
    event.preventDefault();

    const errors = validateTaskForm({ project: projectId, title, mode });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    const payload = isEdit
      ? {
          title: title.trim(),
          description: description.trim(),
          priority,
          assignee: assignee || null,
          deadline: deadline || null,
        }
      : {
          project: projectId,
          title: title.trim(),
          description: description.trim(),
          priority,
          assignee: assignee || null,
          deadline: deadline || null,
        };

    const result = await onSubmit(payload);
    setIsSubmitting(false);

    if (result?.ok) {
      onClose();
    } else if (result?.error?.message) {
      setSubmitError(result.error.message);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      title={isEdit ? 'Edit Task' : 'New Task'}
      onClose={onClose}
      closeDisabled={isSubmitting}
      footer={
        <>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="task-form"
            className="btn btn--primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Task'}
          </button>
        </>
      }
    >
      {submitError && (
        <div className="alert alert--error mb-4" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{submitError}</div>
        </div>
      )}

      <form id="task-form" onSubmit={handleSubmit} noValidate className="grid-form">
        {!isEdit && !fixedProject && (
          <div className="form-group grid-form__full">
            <label htmlFor="task-project" className="form-label form-label--required">
              Project
            </label>
            <select
              id="task-project"
              className={`select ${fieldErrors.project ? 'select--error' : ''}`}
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setAssignee('');
              }}
              disabled={isSubmitting}
            >
              <option value="">Select a project...</option>
              {projectOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {fieldErrors.project && (
              <span className="form-error" role="alert">
                {fieldErrors.project}
              </span>
            )}
          </div>
        )}

        <div className="form-group grid-form__full">
          <label htmlFor="task-title" className="form-label form-label--required">
            Title
          </label>
          <input
            id="task-title"
            type="text"
            className={`input ${fieldErrors.title ? 'input--error' : ''}`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isSubmitting}
            placeholder="e.g., Implement API validation"
          />
          {fieldErrors.title && (
            <span className="form-error" role="alert">
              {fieldErrors.title}
            </span>
          )}
        </div>

        <div className="form-group grid-form__full">
          <label htmlFor="task-description" className="form-label">
            Description
          </label>
          <textarea
            id="task-description"
            className="textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isSubmitting}
            placeholder="Add acceptance criteria or implementation notes..."
          />
        </div>

        <div className="form-group">
          <label htmlFor="task-priority" className="form-label">
            Priority
          </label>
          <select
            id="task-priority"
            className="select"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            disabled={isSubmitting}
          >
            {TASK_PRIORITY_VALUES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="task-deadline" className="form-label">
            Deadline
          </label>
          <input
            id="task-deadline"
            type="date"
            className="input"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            disabled={isSubmitting}
          />
        </div>

        <div className="form-group grid-form__full">
          <label htmlFor="task-assignee" className="form-label">
            Assignee
          </label>
          <select
            id="task-assignee"
            className="select"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            disabled={isSubmitting || (!fixedProject && !projectId)}
          >
            <option value="">Unassigned</option>
            {assigneeOptions.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
      </form>
    </Modal>
  );
}
