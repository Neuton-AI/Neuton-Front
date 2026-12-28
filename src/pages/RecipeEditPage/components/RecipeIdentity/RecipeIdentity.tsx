import type React from 'react'
import { Field, Input } from '@/components/ui'
import type { RecipeEditPageModel } from '../../RecipeEditPage.module'
import { RecipePhotoManager } from '../RecipePhotoManager/RecipePhotoManager'

type Draft = NonNullable<RecipeEditPageModel['draft']>

interface IRecipeIdentity {
  model: RecipeEditPageModel
  draft: Draft
}

export const RecipeIdentity: React.FC<IRecipeIdentity> = ({ model, draft }) => {
  return (
    <>
      <RecipePhotoManager model={model} />
      <Field label="RECIPE NAME" htmlFor="recipe-name">
        <Input
          id="recipe-name"
          required
          maxLength={160}
          value={draft.name}
          onChange={(event) => {
            model.changeField('name', event.target.value)
          }}
        />
      </Field>
      <div className="flex gap-3">
        <Field
          label="PREP TIME · MIN"
          htmlFor="recipe-prep"
          className="min-w-0 flex-1"
        >
          <Input
            id="recipe-prep"
            type="number"
            min={0}
            max={10000}
            step={1}
            value={draft.prepTimeMinutes}
            onChange={(event) => {
              model.changeField('prepTimeMinutes', event.target.value)
            }}
          />
        </Field>
        <Field label="SERVES" htmlFor="recipe-yield" className="min-w-0 flex-1">
          <Input
            id="recipe-yield"
            type="number"
            min={0}
            max={100000}
            step="any"
            value={draft.yieldQuantity}
            onChange={(event) => {
              model.changeField('yieldQuantity', event.target.value)
            }}
          />
        </Field>
      </div>
    </>
  )
}
