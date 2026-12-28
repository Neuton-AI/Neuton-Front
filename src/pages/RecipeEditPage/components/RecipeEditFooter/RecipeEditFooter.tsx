import type React from 'react'
import { IconBox } from '@/components/icons'
import { Button } from '@/components/ui'
import { runInBackground } from '@/lib/runInBackground'
import type { RecipeEditPageModel } from '../../RecipeEditPage.module'

interface IRecipeEditFooter {
  model: RecipeEditPageModel
}

export const RecipeEditFooter: React.FC<IRecipeEditFooter> = ({ model }) => {
  return (
    <footer className="flex shrink-0 gap-3 border-t border-hairline px-4 pb-[max(var(--safe-bottom),20px)] pt-3">
      {model.canArchive && (
        <Button
          variant="outline"
          radius="input"
          aria-label="Archive recipe"
          disabled={model.busy}
          onClick={() => {
            runInBackground(model.archive())
          }}
          className="h-12 w-12 shrink-0 p-0 text-ink"
        >
          <IconBox className="h-5 w-5" />
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        radius="input"
        disabled={model.busy}
        onClick={model.close}
        className="h-12 px-4 text-sm"
      >
        Cancel
      </Button>
      <Button
        type="submit"
        radius="input"
        disabled={model.busy}
        loading={model.saving}
        className="h-12 flex-1 text-sm"
      >
        Save changes
      </Button>
    </footer>
  )
}
