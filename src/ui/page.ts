export const PAGE_PHASES = { camp: 'camp', playing: 'playing', paused: 'paused', unsupported: 'unsupported' } as const
export type PagePhase = (typeof PAGE_PHASES)[keyof typeof PAGE_PHASES]

export const findElement = <Kind extends HTMLElement = HTMLElement>(id: string): Kind => {
  const element = document.getElementById(id)
  if (!element) throw new Error(`index.html has no #${id}`)
  return element as Kind
}

// Starts a one-time CSS animation again even if it is still running
export const replayAnimation = (element: HTMLElement, className: string): void => {
  element.classList.remove(className)
  void element.offsetWidth
  element.classList.add(className)
}
