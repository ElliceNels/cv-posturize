/** @throws {Error} if the page has no element with this `id`. */
export function byId<T extends Element = HTMLElement>(id: string): T {
    const element = document.querySelector<T>(`#${id}`);
    if (!element) throw new Error(`Missing element #${id} in the page`);
    return element;
}
