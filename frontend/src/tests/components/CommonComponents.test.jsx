import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../../components/common/ConfirmDialog.jsx';
import { ErrorBoundary } from '../../components/common/ErrorBoundary.jsx';
import { Modal } from '../../components/common/Modal.jsx';
import { Pagination } from '../../components/common/Pagination.jsx';

describe('Reusable common components', () => {
  it('Modal assigns unique heading IDs, closes on Escape/backdrop, and honors closeDisabled', async () => {
    const user = userEvent.setup();
    const onCloseFirst = vi.fn();
    const onCloseSecond = vi.fn();

    const { rerender } = render(
      <>
        <Modal isOpen title="Outer Modal" onClose={onCloseFirst}>
          <p>Outer body</p>
        </Modal>
        <Modal isOpen title="Inner Modal" onClose={onCloseSecond}>
          <p>Inner body</p>
        </Modal>
      </>,
    );

    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs).toHaveLength(2);
    const firstId = dialogs[0].getAttribute('aria-labelledby');
    const secondId = dialogs[1].getAttribute('aria-labelledby');
    expect(firstId).toBeTruthy();
    expect(secondId).toBeTruthy();
    expect(firstId).not.toBe(secondId);

    await user.keyboard('{Escape}');
    expect(onCloseFirst).toHaveBeenCalledTimes(1);
    expect(onCloseSecond).toHaveBeenCalledTimes(1);
    expect(document.body).toHaveClass('modal-open');

    await user.click(dialogs[0]);
    expect(onCloseFirst).toHaveBeenCalledTimes(2);

    rerender(
      <Modal isOpen title="Locked Modal" onClose={onCloseFirst} closeDisabled>
        <p>Busy</p>
      </Modal>,
    );
    await user.keyboard('{Escape}');
    expect(onCloseFirst).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Close dialog' })).toBeDisabled();

    rerender(<div />);
    expect(document.body).not.toHaveClass('modal-open');
  });

  it('Modal traps Tab and Shift+Tab focus, keeps focus inside, and restores focus on close', async () => {
    const user = userEvent.setup();

    function ModalHarness({ isOpen, onClose }) {
      return (
        <div>
          <button type="button">Outside Before</button>
          <Modal isOpen={isOpen} title="Trap Modal" onClose={onClose}>
            <input type="text" aria-label="First Field" />
            <button type="button">Last Action</button>
          </Modal>
          <button type="button">Outside After</button>
        </div>
      );
    }

    const { rerender } = render(<ModalHarness isOpen={false} onClose={() => {}} />);
    const outsideTrigger = screen.getByRole('button', { name: 'Outside Before' });
    outsideTrigger.focus();
    expect(outsideTrigger).toHaveFocus();

    rerender(<ModalHarness isOpen onClose={() => {}} />);
    const closeBtn = screen.getByRole('button', { name: 'Close dialog' });
    const firstField = screen.getByLabelText('First Field');
    const lastAction = screen.getByRole('button', { name: 'Last Action' });

    // Focus moves inside modal on open (Close dialog is first focusable control)
    expect(closeBtn).toHaveFocus();

    // Forward Tab through all elements and wrap last -> first
    await user.tab();
    expect(firstField).toHaveFocus();
    await user.tab();
    expect(lastAction).toHaveFocus();
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Reverse Shift+Tab wraps first -> last
    await user.tab({ shift: true });
    expect(lastAction).toHaveFocus();
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);

    // Focus returns to triggering button on close
    rerender(<ModalHarness isOpen={false} onClose={() => {}} />);
    expect(outsideTrigger).toHaveFocus();
  });

  it('Modal keeps Tab focus in the topmost nested modal and handles modals with no focusable elements', async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <>
        <Modal isOpen title="Outer Dialog" onClose={() => {}}>
          <button type="button">Outer Action</button>
        </Modal>
        <Modal isOpen title="Inner Dialog" onClose={() => {}}>
          <button type="button">Inner Action</button>
        </Modal>
      </>,
    );

    const dialogs = screen.getAllByRole('dialog');
    const innerClose = dialogs[1].querySelector('button[aria-label="Close dialog"]');
    const innerAction = screen.getByRole('button', { name: 'Inner Action' });

    expect(innerClose).toHaveFocus();
    await user.tab();
    expect(innerAction).toHaveFocus();
    await user.tab();
    expect(innerClose).toHaveFocus();
    expect(dialogs[1].contains(document.activeElement)).toBe(true);

    // Modal with zero focusable controls (closeDisabled disables X button, no children buttons)
    rerender(
      <Modal isOpen title="No Focusables" onClose={() => {}} closeDisabled>
        <p>Static content only</p>
      </Modal>,
    );

    const modalPanel = screen.getByRole('dialog').querySelector('.modal');
    expect(modalPanel).toHaveFocus();
    await user.tab();
    expect(modalPanel).toHaveFocus();
    await user.tab({ shift: true });
    expect(modalPanel).toHaveFocus();
  });

  it('ConfirmDialog handles confirm, cancel, and isBusy state', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { rerender } = render(
      <ConfirmDialog
        isOpen
        title="Delete Item"
        message="Are you sure?"
        confirmLabel="Delete"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <ConfirmDialog
        isOpen
        title="Delete Item"
        message="Are you sure?"
        confirmLabel="Delete"
        isBusy
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByRole('button', { name: 'Processing...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('Pagination handles empty totals, navigation callbacks, and out-of-range pages without inverted ranges', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();

    const { container, rerender } = render(
      <Pagination
        meta={{ page: 1, limit: 10, total: 0, totalPages: 1 }}
        onPageChange={onPageChange}
      />,
    );
    expect(container).toBeEmptyDOMElement();

    rerender(
      <Pagination
        meta={{
          page: 2,
          limit: 10,
          total: 35,
          totalPages: 4,
          hasPrevPage: true,
          hasNextPage: true,
        }}
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getByText('Showing 11–20 of 35')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
    await user.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(onPageChange).toHaveBeenCalledWith(1);

    // Regression test: page > totalPages must never render "Showing 81–35 of 35"
    rerender(
      <Pagination
        meta={{
          page: 9,
          limit: 10,
          total: 35,
          totalPages: 4,
          hasPrevPage: true,
          hasNextPage: false,
        }}
        onPageChange={onPageChange}
      />,
    );
    expect(screen.queryByText(/81–35/)).not.toBeInTheDocument();
    expect(screen.getByText('35 total')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  it('ErrorBoundary catches descendant render errors and renders fallback UI', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    function Boom() {
      throw new Error('Render crash');
    }

    try {
      render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      );

      expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try Again' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reload Application' })).toBeInTheDocument();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('Modal preserves focus restoration across parent re-renders with inline onClose', async () => {
    const user = userEvent.setup();

    function Wrapper() {
      const [open, setOpen] = useState(false);
      const [ticks, setTicks] = useState(0);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open Dialog
          </button>
          <Modal isOpen={open} title="Stable Modal" onClose={() => setOpen(false)}>
            <button type="button" onClick={() => setTicks((t) => t + 1)}>
              Re-render {ticks}
            </button>
          </Modal>
        </div>
      );
    }

    render(<Wrapper />);
    const trigger = screen.getByRole('button', { name: 'Open Dialog' });
    await user.click(trigger);

    const rerenderBtn = screen.getByRole('button', { name: 'Re-render 0' });
    await user.click(rerenderBtn);
    expect(screen.getByRole('button', { name: 'Re-render 1' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });
});
