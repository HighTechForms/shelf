// Minimal types for the parts of vendored foliate-js that Shelf uses.
declare module '$foliate/view.js' {
  export function makeBook(file: File): Promise<{ getCover?(): Promise<Blob | null>; destroy?(): void }>;
  export class View extends HTMLElement {
    open(book: Blob | File | object): Promise<void>;
    init(opts: { lastLocation?: string; showTextStart?: boolean }): Promise<void>;
    goTo(target: string | number): Promise<void>;
    close(): void;
    next(distance?: number): Promise<void>;
    prev(distance?: number): Promise<void>;
    goLeft(): Promise<void>;
    goRight(): Promise<void>;
    book: { metadata?: { title?: string | Record<string, string> } };
    renderer: HTMLElement & { setStyles(css: string): void };
  }
}
