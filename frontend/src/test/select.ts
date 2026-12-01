/**
 * Test helpers for `FormSelect` (Radix Select drawn by the app): the trigger is a
 * `combobox` button, its options exist only while the list is open.
 */
import { screen, waitFor } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

/** Current value of a FormSelect trigger (what `select.value` was). */
export function selectValue(trigger: HTMLElement): string {
  return trigger.dataset.value ?? ''
}

async function openList(user: UserEvent, trigger: HTMLElement) {
  await user.click(trigger)
  return screen.findByRole('listbox')
}

async function closeList(user: UserEvent) {
  await user.keyboard('{Escape}')
  await waitFor(() => {
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
}

/** Labels of the selectable options, in order (opens and closes the list). */
export async function optionLabels(user: UserEvent, trigger: HTMLElement): Promise<string[]> {
  const listbox = await openList(user, trigger)
  const labels = Array.from(listbox.querySelectorAll('[role="option"]')).map(
    (option) => option.textContent.trim(),
  )
  await closeList(user)
  return labels
}

/** Picks the option whose label or value is `choice` (like `user.selectOptions`). */
export async function pickOption(user: UserEvent, trigger: HTMLElement, choice: string) {
  const listbox = await openList(user, trigger)
  const options = Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]'))
  const option =
    options.find((candidate) => candidate.dataset.value === choice) ??
    options.find((candidate) => candidate.textContent.trim() === choice)
  if (!option) {
    throw new Error(
      `No option "${choice}" in [${options.map((o) => `${o.textContent} (${o.dataset.value ?? ''})`).join(', ')}]`,
    )
  }
  await user.click(option)
  await waitFor(() => {
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
}
