import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Plus } from 'lucide-react';
import { createBugRequest, listBugsRequest } from '../../services/bug.service.js';
import { extractApiError } from '../../utils/errorHandler.js';
import { BugFormModal } from '../bugs/BugFormModal.jsx';
import { BugTable } from '../bugs/BugTable.jsx';
import { Pagination } from '../common/Pagination.jsx';

export function ProjectBugsPanel({ project, canManage, isArchived, onBugsChanged }) {
  const [bugs, setBugs] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);

  const loadBugs = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await listBugsRequest(
          { project: project.id, page, limit: 10, sortBy: 'createdAt', sortOrder: 'desc' },
          { signal },
        );
        setBugs(res.bugs);
        setMeta(res.meta);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setError(extractApiError(err, 'Unable to load project bugs.').message);
      } finally {
        setIsLoading(false);
      }
    },
    [project.id, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadBugs(controller.signal);
    return () => controller.abort();
  }, [loadBugs]);

  async function handleCreateSubmit(payload) {
    try {
      await createBugRequest(payload);
      setNotice('Bug reported successfully.');
      setPage(1);
      await loadBugs();
      onBugsChanged?.();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: extractApiError(err, 'Unable to report bug.') };
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {notice && (
        <div className="alert alert--success" role="status">
          <div className="alert__content">{notice}</div>
        </div>
      )}

      {error && (
        <div className="alert alert--error" role="alert">
          <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
          <div className="alert__content">{error}</div>
        </div>
      )}

      {!isArchived && (
        <div className="flex justify-end">
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => setCreateOpen(true)}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Report Bug</span>
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="card">
          <div className="card__body loading-state" role="status">
            <span className="spinner spinner--lg" aria-hidden="true" />
            <span>Loading bugs...</span>
          </div>
        </div>
      ) : (
        <>
          <BugTable
            bugs={bugs}
            showProjectColumn={false}
            emptyTitle="No bugs reported in this project"
            emptyDescription={
              !isArchived
                ? 'Report a bug to start tracking triage and resolution.'
                : 'Bugs reported for this project will appear here.'
            }
          />
          <Pagination meta={meta} onPageChange={setPage} />
        </>
      )}

      <BugFormModal
        isOpen={createOpen}
        mode="create"
        fixedProject={project}
        canAssign={canManage}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateSubmit}
      />
    </div>
  );
}
