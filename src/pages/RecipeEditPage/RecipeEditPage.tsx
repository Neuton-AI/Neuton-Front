import type React from 'react'
import { BarcodeScanner } from '@/components/BarcodeScanner/BarcodeScanner'
import { ErrorState, InlineNotice, Spinner } from '@/components/feedback'
import { runInBackground } from '@/lib/runInBackground'
import { IngredientsPanel } from './components/IngredientsPanel/IngredientsPanel'
import { PreparationPanel } from './components/PreparationPanel/PreparationPanel'
import { RecipeEditFooter } from './components/RecipeEditFooter/RecipeEditFooter'
import {
  RecipeEditHeader,
  RecipeEditTabs,
} from './components/RecipeEditHeader/RecipeEditHeader'
import {
  type RecipeEditPageModel,
  useRecipeEditPage,
} from './RecipeEditPage.module'

export const RecipeEditPage: React.FC = () => {
  return <RecipeEditView model={useRecipeEditPage()} />
}

interface IRecipeEditView {
  model: RecipeEditPageModel
}

const RecipeEditView: React.FC<IRecipeEditView> = ({ model }) => {
  const { draft, recipe, busy, canManage } = model
  const scanner =
    canManage && model.scanIngredient ? (
      <BarcodeScanner
        onDetected={(barcode) => {
          runInBackground(model.linkBarcode(barcode))
        }}
        onClose={model.closeScanner}
        busy={model.scanBusy}
        error={model.scanError}
        ingredient={model.scanIngredient}
        currency={model.scanCurrency}
        onManualSave={(details) => {
          runInBackground(model.linkManualProduct(details))
        }}
        onModeChange={model.clearScanError}
        startInManualMode={model.linkingFromDetails}
      />
    ) : null

  if (model.linkingFromDetails) {
    if (!model.loading && scanner && !model.scanIngredient?.linked)
      return scanner
    return (
      <main className="mx-auto flex min-h-dvh max-w-shell flex-col items-start gap-4 bg-surface-canvas px-4 pt-[max(var(--safe-top),16px)]">
        <button
          type="button"
          className="text-brand-primary-active"
          onClick={model.close}
        >
          Back to recipe
        </button>
        {model.loading ? (
          <div role="status" aria-label="Loading ingredient">
            <Spinner />
          </div>
        ) : (
          <ErrorState
            message={
              model.error ?? 'This ingredient is unavailable for linking.'
            }
          />
        )}
      </main>
    )
  }

  return (
    <main className="mx-auto flex h-[100dvh] max-w-shell flex-col bg-surface-canvas pt-[max(var(--safe-top),16px)]">
      <RecipeEditHeader model={model} />
      {canManage &&
        model.conflicts.map((field) => (
          <div key={field} role="status" className="px-4 py-2 text-sm">
            {field} changed elsewhere while you were editing.
            <button
              type="button"
              className="mx-2 underline"
              onClick={() => {
                model.resolveConflict(field, 'local')
              }}
            >
              Keep my change
            </button>
            <button
              type="button"
              className="underline"
              onClick={() => {
                model.resolveConflict(field, 'server')
              }}
            >
              Use server change
            </button>
          </div>
        ))}
      {model.loading ? (
        <div
          role="status"
          aria-label="Loading recipe"
          className="flex flex-1 items-center justify-center"
        >
          <Spinner />
        </div>
      ) : null}
      {model.error ? (
        <div className="px-4 pb-3">
          <ErrorState
            message={model.error}
            onRetry={!draft ? model.retry : undefined}
          />
        </div>
      ) : null}
      {!model.loading && !canManage ? (
        <div className="px-4">
          <InlineNotice>
            You don’t have permission to edit this recipe.
          </InlineNotice>
        </div>
      ) : null}
      {!model.loading && draft && recipe && canManage ? (
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault()
            runInBackground(model.save())
          }}
          noValidate
        >
          <RecipeEditTabs model={model} />
          <fieldset disabled={busy} className="min-h-0 min-w-0 flex-1">
            <div
              ref={model.carouselRef}
              onScroll={model.onCarouselScroll}
              className="no-scrollbar flex h-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain scroll-smooth motion-reduce:scroll-auto"
            >
              <IngredientsPanel model={model} />
              <PreparationPanel model={model} />
            </div>
          </fieldset>
          <RecipeEditFooter model={model} />
        </form>
      ) : null}
      {!model.loading && !recipe && !model.error ? (
        <p className="px-4 text-ink-muted">Recipe not found.</p>
      ) : null}
      {scanner}
    </main>
  )
}
