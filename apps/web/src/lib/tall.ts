/** Writes an element's height on it as `--tall`: one taller than the window then sticks by its foot, not its head. */
export function keepTall(el: HTMLElement): () => void {
  const watch = new ResizeObserver(() => el.style.setProperty('--tall', `${el.offsetHeight}px`))
  watch.observe(el)
  return () => watch.disconnect()
}
