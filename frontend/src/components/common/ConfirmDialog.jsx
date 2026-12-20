import { Modal } from './Modal.jsx';

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  isBusy = false,
  onConfirm,
  onCancel,
}) {
  const buttonClass = variant === 'danger' ? 'btn btn--danger' : 'btn btn--primary';

  return (
    <Modal
      isOpen={isOpen}
      title={title}
      onClose={onCancel}
      size="sm"
      closeDisabled={isBusy}
      footer={
        <>
          <button type="button" className="btn btn--secondary" onClick={onCancel} disabled={isBusy}>
            {cancelLabel}
          </button>
          <button type="button" className={buttonClass} onClick={onConfirm} disabled={isBusy}>
            {isBusy ? 'Processing...' : confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-secondary">{message}</p>
    </Modal>
  );
}
