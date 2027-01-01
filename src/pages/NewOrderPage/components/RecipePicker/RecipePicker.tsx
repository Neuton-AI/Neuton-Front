import type { RefObject } from 'react'
import { createPortal } from 'react-dom'
import { IconPlus, IconSearch } from '@/components/icons'
import type { Recipe } from '@/features/recipes/types'
import { CatalogThumbnail } from '@/pages/CatalogPage/components/CatalogThumbnail/CatalogThumbnail'
import { useRecipeCardThumbnail } from '@/pages/CatalogPage/components/RecipeCard/RecipeCard.module'
import layout from '../../NewOrderPage.module.css'
import { useRecipePicker } from './RecipePicker.module'
import styles from './RecipePicker.module.css'

type RecipePickerProps = {
  recipes: readonly Recipe[]
  loading: boolean
  error: boolean
  disabled: boolean
  scrollArea: RefObject<HTMLElement | null>
  itemsSection: RefObject<HTMLElement | null>
  onAdd: (recipe: Recipe) => void
}

function RecipePickerThumbnail({ recipe }: { recipe: Recipe }) {
  const { thumbnailUrl, onImageError } = useRecipeCardThumbnail(recipe)
  return (
    <CatalogThumbnail
      compact
      imageUrl={thumbnailUrl}
      onImageError={onImageError}
    />
  )
}

export function RecipePicker({
  recipes,
  loading,
  error,
  disabled,
  scrollArea,
  itemsSection,
  onAdd,
}: RecipePickerProps) {
  const picker = useRecipePicker(recipes, onAdd, scrollArea, itemsSection)
  const count = picker.matches.length
  let status = ''
  if (loading) {
    status = 'Loading shop recipes…'
  } else if (error) {
    status = 'Could not load shop recipes.'
  } else if (!recipes.length) {
    status = 'No active, verified recipes yet.'
  } else if (!count) {
    status = 'No matching recipes.'
  }

  return (
    <>
      <button
        ref={picker.trigger}
        type="button"
        className={layout.addItem}
        aria-expanded={picker.open}
        aria-controls={picker.open ? picker.panelId : undefined}
        disabled={disabled}
        onClick={picker.toggle}
      >
        <IconPlus className="h-4 w-4" /> Add item
      </button>
      {picker.rendered && scrollArea.current
        ? createPortal(
            <div
              ref={picker.panel}
              id={picker.panelId}
              className={styles.panel}
              aria-hidden={picker.exiting || undefined}
              data-exiting={picker.exiting ? 'true' : undefined}
              onTransitionEnd={picker.finishExit}
            >
              <div className={styles.search}>
                <IconSearch className="h-4.5 w-4.5 shrink-0" />
                <input
                  ref={picker.input}
                  role="combobox"
                  aria-label="Search recipes"
                  type="text"
                  aria-expanded={picker.open}
                  aria-autocomplete="list"
                  aria-controls={picker.listId}
                  tabIndex={picker.exiting ? -1 : undefined}
                  aria-activedescendant={
                    picker.activeId
                      ? picker.optionId(picker.activeId)
                      : undefined
                  }
                  placeholder="Search recipes"
                  autoComplete="off"
                  maxLength={120}
                  value={picker.query}
                  onChange={(event) => {
                    picker.changeQuery(event.target.value)
                  }}
                  onKeyDown={picker.onKeyDown}
                />
              </div>
              <div className={styles.count}>
                <span>Shop recipes</span>
                <span role="status">
                  {count} {count === 1 ? 'recipe' : 'recipes'}
                </span>
              </div>
              {status ? (
                <p role="status" className={styles.status}>
                  {status}
                </p>
              ) : null}
              <div
                ref={picker.list}
                id={picker.listId}
                role="listbox"
                aria-label="Shop recipes"
                aria-busy={loading}
                className={styles.options}
              >
                {picker.matches.map((recipe) => {
                  const selectable = picker.selectableIds.has(recipe.id)
                  return (
                    <div
                      id={picker.optionId(recipe.id)}
                      key={recipe.id}
                      role="option"
                      tabIndex={-1}
                      aria-selected={picker.activeId === recipe.id}
                      aria-disabled={!selectable || undefined}
                      className={styles.option}
                      onClick={() => {
                        picker.choose(recipe)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          picker.choose(recipe)
                        }
                      }}
                    >
                      <RecipePickerThumbnail recipe={recipe} />
                      <span title={recipe.name}>{recipe.name}</span>
                      {!selectable ? (
                        <small>Pricing requires sync</small>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </div>,
            scrollArea.current,
          )
        : null}
    </>
  )
}
