import type React from 'react'
import { DiagnosticId } from '@/components/ErrorBoundary/DiagnosticId'
import { InlineNotice } from '@/components/feedback'
import { IconBox, IconEdit } from '@/components/icons'
import { VerificationStatusIcon } from '@/components/VerificationStatus/VerificationStatus'
import { runInBackground } from '@/lib/runInBackground'
import type { RecipeDetailPageModel } from '../../RecipeDetailPage.module'

const actionClassName =
  'inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-card text-body font-semibold'

interface IRecipeCostWarning {
  exiting: boolean
}

const RecipeCostWarning: React.FC<IRecipeCostWarning> = ({ exiting }) => {
  return (
    <div
      id="recipe-cost-warning"
      role="note"
      data-exiting={exiting}
      className="recipe-cost-warning pointer-events-none absolute bottom-[calc(100%+0px)] right-0 flex w-[calc(50%-6px)] flex-col items-end"
    >
      <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-input bg-semantic-error-strong py-2 pl-2.5 pr-3 text-label font-semibold text-white">
        <VerificationStatusIcon verified={false} className="h-4 w-4 shrink-0" />
        Danger: Incomplete cost
      </span>
      <svg
        className="h-1.5 w-3 self-center text-semantic-error-strong"
        viewBox="0 0 12 6"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M0 0H12L6 6Z" />
      </svg>
    </div>
  )
}

interface IRecipeDetailActions {
  model: RecipeDetailPageModel
}

export const RecipeDetailActions: React.FC<IRecipeDetailActions> = ({
  model,
}) => {
  const verifyError = model.recipe ? model.verifyError : undefined
  const { verifyDiagnosticId } = model
  if (!model.canEdit && !model.canVerify && !model.canArchive && !verifyError)
    return null
  return (
    <div className="relative flex shrink-0 flex-col gap-3 border-t border-hairline px-5 pt-3">
      {verifyError ? (
        <InlineNotice tone="error">
          {verifyError}
          {verifyDiagnosticId && (
            <DiagnosticId
              key={verifyDiagnosticId}
              diagnosticId={verifyDiagnosticId}
            />
          )}
        </InlineNotice>
      ) : null}
      {model.archiveError ? (
        <InlineNotice tone="error">{model.archiveError}</InlineNotice>
      ) : null}
      <div className="relative flex items-center gap-3">
        {model.showCostWarning ? (
          <RecipeCostWarning exiting={model.costWarningExiting} />
        ) : null}
        {model.canEdit && (
          <button
            type="button"
            onClick={() => {
              model.edit()
            }}
            className={`${actionClassName} border border-hairline bg-surface-canvas text-ink`}
          >
            <IconEdit className="h-4.5 w-4.5 shrink-0" strokeWidth={1.5} />
            Edit Recipe
          </button>
        )}
        {model.canVerify && (
          <button
            type="button"
            disabled={model.verifyPending || model.archivePending}
            aria-busy={model.verifyPending}
            aria-describedby={`recipe-review-description${model.showCostWarning ? ' recipe-cost-warning' : ''}`}
            onClick={() => {
              runInBackground(model.verify())
            }}
            className={`${actionClassName} pressable bg-brand-teal text-ink disabled:cursor-not-allowed disabled:opacity-45`}
          >
            <VerificationStatusIcon verified className="h-4.5 w-4.5 shrink-0" />
            {model.verifyPending ? 'Verifying…' : 'Verify Recipe'}
          </button>
        )}
        {model.canArchive && (
          <button
            type="button"
            disabled={model.archivePending}
            aria-busy={model.archivePending}
            onClick={() => {
              runInBackground(model.archive())
            }}
            className={`${actionClassName} pressable border border-hairline bg-surface-card text-ink disabled:cursor-not-allowed disabled:opacity-45`}
          >
            <IconBox className="h-4.5 w-4.5 shrink-0" strokeWidth={1.5} />
            {model.archivePending ? 'Archiving…' : 'Archive Recipe'}
          </button>
        )}
      </div>
    </div>
  )
}
