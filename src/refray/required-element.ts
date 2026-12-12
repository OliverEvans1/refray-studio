/** Report broken chapter markup at mount time, before starting the render loop. */
export function requiredElement<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Required REFRAY element missing: ${selector}`);
  return element;
}
