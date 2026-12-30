// DOM helpers shared by the extension pages (popup, side panel, options, what's new).

type ElementConstructor<T extends HTMLElement> = new () => T;

/**
 * Element with this id, checked to be of the expected type. A missing or different
 * element is a bug in the page's HTML: it throws at load time instead of failing later.
 */
export function requiredElement<T extends HTMLElement = HTMLElement>(
  id: string,
  type?: ElementConstructor<T>
): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element: #${id}`);
  if (type && !(el instanceof type)) throw new Error(`#${id} is not a ${type.name}`);
  return el as T;
}
