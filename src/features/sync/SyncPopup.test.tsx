import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { normalizeError, type ErrorContext } from './errors';
import { SyncPopup } from './SyncPopup';
import { SyncStatus } from './SyncStatus';

const syncStatus = vi.hoisted(() => ({ value: null as null | Record<string, unknown> }));

vi.mock('./SyncStatus.module', () => ({ useSyncStatus: () => syncStatus.value }));
vi.mock('./SyncConflicts', () => ({ SyncConflicts: () => null }));

const identity: ErrorContext = {
  scope: { key: 'test:shop', userId: 'test', shopId: 'shop' },
  entity: 'recipe',
  documentId: 'recipe-one',
  operation: 'edit',
  phase: 'push',
  operationId: 'edit-one',
  revision: 1,
};
const errors = [
  normalizeError(new ApiError('sensitive backend message', 403), { ...identity, savedLocally: true })!,
  normalizeError(new ApiError('private stack', 503), {
    ...identity,
    entity: 'receipt',
    operation: 'upload',
    documentId: 'receipt-two',
    operationId: 'upload-two',
    sourceIndex: 1,
  })!,
];

describe('sync popup', () => {
  it('opens all entity/action failures and recovery controls without rendering diagnostics', () => {
    const retry = vi.fn();
    const exportPending = vi.fn(async () => {});
    function Harness() {
      const [opened, setOpened] = useState(false);
      return (
        <SyncPopup
          tone="error"
          title="Recipe · Edit"
          message="Permission denied"
          errors={errors}
          pending={2}
          processing={0}
          online
          opened={opened}
          setOpened={setOpened}
          retry={retry}
          exportPending={exportPending}
          onSignIn={() => {}}
        />
      );
    }
    render(
      <MemoryRouter>
        <Harness />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Permission denied' }));
    expect(
      screen.getByRole('button', { name: 'Permission denied' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Recipe · Edit')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ask owner' })).toHaveAttribute('href', '/settings/shop');
    fireEvent.click(screen.getByRole('button', { name: 'Export work' }));
    expect(exportPending).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Retry sync' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next issue' }));
    expect(screen.getByText('Receipt · Upload')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Server unavailable');
    expect(screen.getByText('File 2')).toBeVisible();
    expect(screen.queryByText(/sensitive|private/)).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Retry sync' })[0]);
    expect(retry).toHaveBeenCalledOnce();
  });
  it.each([
    ['success', 'Upload succeeded'],
  ] as const)('announces %s and retains a compact toggle', (tone, message) => {
    render(
      <MemoryRouter>
        <SyncPopup
          tone={tone}
          title="Receipt · Upload"
          message={message}
          errors={[]}
          pending={0}
          processing={0}
          online
          opened={false}
          setOpened={() => {}}
          retry={() => {}}
          exportPending={async () => {}}
          onSignIn={() => {}}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: message })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
  it('marks local persistence failures unsaved with an export action', () => {
    const error = normalizeError(
      new DOMException('quota', 'QuotaExceededError'),
      { ...identity, phase: 'local-persistence', savedLocally: false },
    )!;
    render(
      <MemoryRouter>
        <SyncPopup
          tone="error"
          title="Recipe · Edit"
          message={error.message}
          errors={[error]}
          pending={0}
          processing={0}
          online
          opened
          setOpened={() => {}}
          retry={() => {}}
          exportPending={async () => {}}
          onSignIn={() => {}}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('Change unsaved')).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Export work' })).toHaveLength(
      1,
    );
    expect(screen.queryByText(/queued/)).not.toBeInTheDocument();
  });

  it('links a quota-blocked draft to usage and retries only the selected operation', () => {
    const retry = vi.fn();
    const error = normalizeError(new ApiError('Limit reached', 409, 'QUOTA_EXCEEDED', undefined, undefined, {
      resource: 'receipts', limit: 25, resetsAt: '2027-01-01T05:00:00.000Z',
    }), { ...identity, entity: 'receipt', operation: 'upload', savedLocally: true })!;
    render(
      <MemoryRouter>
        <SyncPopup
          tone="error"
          title="Receipt · Upload"
          message={error.message}
          errors={[error]}
          pending={1}
          processing={0}
          online
          opened
          setOpened={() => {}}
          retry={retry}
          exportPending={async () => {}}
          onSignIn={() => {}}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Monthly receipt limit reached (25)');
    expect(screen.getByText('Draft saved on this device')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Plan & usage' })).toHaveAttribute('href', '/settings/plan');
    fireEvent.click(screen.getByRole('button', { name: 'Retry draft' }));
    expect(retry).toHaveBeenCalledExactlyOnceWith(identity.operationId);
  });
});


function makeStatus(overrides: Record<string, unknown> = {}) {
  return {
    tone: 'error',
    title: 'Recipe Edit',
    message: 'Permission denied',
    errors: [errors[0]],
    pending: 1,
    processing: 0,
    online: true,
    opened: false,
    setOpened: vi.fn(),
    retry: vi.fn(),
    exportPending: vi.fn(async () => {}),
    onSignIn: vi.fn(),
    ...overrides,
  };
}

describe('sync popup exit', () => {
  it('hides an exiting popup from assistive tech, collapses it, and reports transitionend', () => {
    const onExitEnd = vi.fn();
    const setOpened = vi.fn();
    const { container } = render(
      <MemoryRouter>
        <SyncPopup
          exiting
          onExitEnd={onExitEnd}
          tone="error"
          title="Recipe Edit"
          message="Permission denied"
          errors={errors}
          pending={2}
          processing={0}
          online
          opened
          setOpened={setOpened}
          retry={() => {}}
          exportPending={async () => {}}
          onSignIn={() => {}}
        />
      </MemoryRouter>,
    );
    const aside = container.querySelector<HTMLElement>('.sync-popup')!;
    expect(aside).toHaveAttribute('aria-hidden', 'true');
    expect(aside).toHaveAttribute('data-exiting', 'true');
    expect(screen.queryByRole('complementary', { name: 'Sync status' })).toBeNull();
    expect(aside.querySelector('.sync-popup__pill--opened')).toBeNull();
    expect(aside.querySelector('.sync-popup__message')).toBeNull();
    expect(aside.querySelector('.sync-popup__actions')).toBeNull();
    const button = aside.querySelector('button')!;
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(setOpened).not.toHaveBeenCalled();
    fireEvent.transitionEnd(aside);
    expect(onExitEnd).toHaveBeenCalledOnce();
  });

  it('keeps the last sync status for its exit and removes it after the fallback timer', async () => {
    syncStatus.value = makeStatus({ opened: true });
    const { container, rerender } = render(
      <MemoryRouter><SyncStatus /></MemoryRouter>,
    );
    const aside = container.querySelector<HTMLElement>('.sync-popup')!;
    expect(aside.querySelector('.sync-popup__pill--opened')).not.toBeNull();
    expect(screen.getByRole('complementary', { name: 'Sync status' })).toBeInTheDocument();

    syncStatus.value = null;
    rerender(<MemoryRouter><SyncStatus /></MemoryRouter>);

    const exiting = container.querySelector<HTMLElement>('.sync-popup')!;
    expect(exiting).toBe(aside);
    expect(exiting).toHaveAttribute('data-exiting', 'true');
    expect(exiting).toHaveAttribute('aria-hidden', 'true');
    expect(exiting.querySelector('.sync-popup__pill--opened')).toBeNull();
    expect(exiting.querySelector('.sync-popup__message')).toBeNull();
    expect(exiting.querySelector('.sync-popup__actions')).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'Sync status' })).toBeNull();
    await waitFor(() => expect(container.querySelector('.sync-popup')).toBeNull());
  });

  it('finishes the sync status exit early on transitionend', () => {
    syncStatus.value = makeStatus();
    const { container, rerender } = render(
      <MemoryRouter><SyncStatus /></MemoryRouter>,
    );
    syncStatus.value = null;
    rerender(<MemoryRouter><SyncStatus /></MemoryRouter>);
    const aside = container.querySelector<HTMLElement>('.sync-popup')!;
    expect(aside).toHaveAttribute('data-exiting', 'true');
    fireEvent.transitionEnd(aside);
    expect(container.querySelector('.sync-popup')).toBeNull();
  });

  it('cancels a pending sync status unmount when a new status appears during exit', async () => {
    syncStatus.value = makeStatus();
    const { container, rerender } = render(
      <MemoryRouter><SyncStatus /></MemoryRouter>,
    );
    syncStatus.value = null;
    rerender(<MemoryRouter><SyncStatus /></MemoryRouter>);
    expect(container.querySelector('.sync-popup')).toHaveAttribute('data-exiting', 'true');

    syncStatus.value = makeStatus({ message: 'Back online', tone: 'success', errors: [] });
    rerender(<MemoryRouter><SyncStatus /></MemoryRouter>);
    const aside = container.querySelector<HTMLElement>('.sync-popup')!;
    expect(aside).not.toHaveAttribute('data-exiting');
    expect(aside).not.toHaveAttribute('aria-hidden');
    expect(screen.getByRole('button', { name: 'Back online' })).toHaveAttribute('aria-expanded', 'false');
    await new Promise((resolve) => setTimeout(resolve, 180));
    expect(container.querySelector('.sync-popup')).toBe(aside);
    expect(screen.getByRole('button', { name: 'Back online' })).toBeInTheDocument();
  });

  it('surfaces a full-gallery conflict with Make room, Retry, and Abandon upload controls', () => {
    const onRetryGallery = vi.fn();
    const onAbandonGallery = vi.fn();
    const galleryFullError = normalizeError(
      new ApiError('A recipe can have at most 5 photos.', 409, 'RECIPE_GALLERY_FULL'),
      { ...identity, operation: 'gallery', savedLocally: true },
    )!;
    render(
      <MemoryRouter>
        <SyncPopup
          tone="error"
          title="Recipe · Photos"
          message={galleryFullError.message}
          errors={[galleryFullError]}
          pending={0}
          processing={0}
          online
          opened
          setOpened={() => {}}
          retry={() => {}}
          exportPending={async () => {}}
          onSignIn={() => {}}
          onRetryGallery={onRetryGallery}
          onAbandonGallery={onAbandonGallery}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('Recipe · Photos')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Gallery full');
    expect(screen.getByRole('link', { name: 'Make room' })).toHaveAttribute(
      'href',
      '/catalog/recipes/recipe-one/edit',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetryGallery).toHaveBeenCalledWith('recipe-one');
    fireEvent.click(screen.getByRole('button', { name: 'Abandon upload' }));
    expect(onAbandonGallery).toHaveBeenCalledWith('recipe-one');
  });
});
