import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { getProjectByIdRequest, listProjectsRequest } from '../../services/project.service.js';
import { BUG_SEVERITIES, BUG_SEVERITY_VALUES } from '../../utils/constants.js';
import { validateBugForm } from '../../utils/validators.js';
import { Modal } from '../common/Modal.jsx';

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

export function BugFormModal({
  isOpen,
  mode = 'create',
  bug = null,
  fixedProject = null,
  canAssign = false,
  onClose,
  onSubmit,
}) {
  const isEdit = mode === 'edit';

  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [reproductionSteps, setReproductionSteps] = useState('');
  const [expectedResult, setExpectedResult] = useState('');
  const [actualResult, setActualResult] = useState('');
  const [severity, setSeverity] = useState(BUG_SEVERITIES.MEDIUM);
  const [assignee, setAssignee] = useState('');
  const [projectOptions, setProjectOptions] = useState([]);
  const [assigneeOptions, setAssigneeOptions] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const initialProjectId = fixedProject?.id ?? bug?.project?.id ?? '';
    setProjectId(initialProjectId);
    setTitle(isEdit && bug ? bug.title : '');
    setDescription(isEdit && bug ? (bug.description ?? '') : '');
    setReproductionSteps(isEdit && bug ? (bug.reproductionSteps ?? '') : '');
    setExpectedResult(isEdit && bug ? (bug.expectedResult ?? '') : '');
    setActualResult(isEdit && bug ? (bug.actualResult ?? '') : '');
    setSeverity(isEdit && bug ? bug.severity : BUG_SEVERITIES.MEDIUM);
    setAssignee(isEdit && bug?.assignee?.id ? bug.assignee.id : '');
    setFieldErrors({});
    setSubmitError(null);
  }, [isOpen, isEdit, bug, fixedProject]);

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
    if (!isOpen || !canAssign) {
      setAssigneeOptions([]);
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
  }, [isOpen, canAssign, fixedProject, projectId]);

  async function handleSubmit(event) {
    event.preventDefault();

    const errors = validateBugForm({
      project: projectId,
      title,
      description,
      reproductionSteps,
      expectedResult,
      actualResult,
      mode,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    const payload = {
      title: title.trim(),
      description: description.trim(),
      reproductionSteps: reproductionSteps.trim(),
      expectedResult: expectedResult.trim(),
      actualResult: actualResult.trim(),
      severity,
    };

    if (!isEdit) {
      payload.project = projectId;
    }

    if (canAssign) {
      payload.assignee = assignee || null;
    }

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
      title={isEdit ? 'Edit Bug' : 'Report Bug'}
      size="lg"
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
            form="bug-form"
            className="btn btn--primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Report Bug'}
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

      <form id="bug-form" onSubmit={handleSubmit} noValidate className="grid-form">
        {!isEdit && !fixedProject && (
          <div className="form-group grid-form__full">
            <label htmlFor="bug-project" className="form-label form-label--required">
              Project
            </label>
            <select
              id="bug-project"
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
          <label htmlFor="bug-title" className="form-label form-label--required">
            Title
          </label>
          <input
            id="bug-title"
            type="text"
            className={`input ${fieldErrors.title ? 'input--error' : ''}`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isSubmitting}
            placeholder="e.g., Login redirect loops on expired session"
          />
          {fieldErrors.title && (
            <span className="form-error" role="alert">
              {fieldErrors.title}
            </span>
          )}
        </div>

        <div className="form-group grid-form__full">
          <label htmlFor="bug-description" className="form-label form-label--required">
            Description
          </label>
          <textarea
            id="bug-description"
            className={`textarea ${fieldErrors.description ? 'textarea--error' : ''}`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isSubmitting}
            placeholder="Describe the defect and its impact..."
          />
          {fieldErrors.description && (
            <span className="form-error" role="alert">
              {fieldErrors.description}
            </span>
          )}
        </div>

        <div className="form-group grid-form__full">
          <label htmlFor="bug-repro-steps" className="form-label form-label--required">
            Reproduction Steps
          </label>
          <textarea
            id="bug-repro-steps"
            className={`textarea ${fieldErrors.reproductionSteps ? 'textarea--error' : ''}`}
            value={reproductionSteps}
            onChange={(e) => setReproductionSteps(e.target.value)}
            disabled={isSubmitting}
            placeholder="1. Go to... 2. Click... 3. Observe..."
          />
          {fieldErrors.reproductionSteps && (
            <span className="form-error" role="alert">
              {fieldErrors.reproductionSteps}
            </span>
          )}
        </div>

        <div className="form-group">
          <label htmlFor="bug-expected" className="form-label form-label--required">
            Expected Result
          </label>
          <textarea
            id="bug-expected"
            className={`textarea ${fieldErrors.expectedResult ? 'textarea--error' : ''}`}
            value={expectedResult}
            onChange={(e) => setExpectedResult(e.target.value)}
            disabled={isSubmitting}
            placeholder="What should happen?"
          />
          {fieldErrors.expectedResult && (
            <span className="form-error" role="alert">
              {fieldErrors.expectedResult}
            </span>
          )}
        </div>

        <div className="form-group">
          <label htmlFor="bug-actual" className="form-label form-label--required">
            Actual Result
          </label>
          <textarea
            id="bug-actual"
            className={`textarea ${fieldErrors.actualResult ? 'textarea--error' : ''}`}
            value={actualResult}
            onChange={(e) => setActualResult(e.target.value)}
            disabled={isSubmitting}
            placeholder="What actually happens?"
          />
          {fieldErrors.actualResult && (
            <span className="form-error" role="alert">
              {fieldErrors.actualResult}
            </span>
          )}
        </div>

        <div className="form-group">
          <label htmlFor="bug-severity" className="form-label">
            Severity
          </label>
          <select
            id="bug-severity"
            className="select"
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            disabled={isSubmitting}
          >
            {BUG_SEVERITY_VALUES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {canAssign && (
          <div className="form-group">
            <label htmlFor="bug-assignee" className="form-label">
              Assignee
            </label>
            <select
              id="bug-assignee"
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
        )}
      </form>
    </Modal>
  );
}
