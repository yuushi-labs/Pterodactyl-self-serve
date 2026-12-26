/**
 * Cross-extension footer line ("Yuushi-Labs 2026" or "Yuushi-Labs 2026-<year>").
 *
 * Three extensions (self-serve / pterodactyl-ja / discord-auth) can be installed
 * together, and only one of them must add the line below the Pterodactyl
 * copyright notice on every page (signed in and signed out). They coordinate
 * through a shared protocol:
 *
 *  - `window.__yuushiLabsFooterOwner` holds the id of the extension in charge.
 *  - The inserted element carries `data-yuushi-labs-footer="1"` and
 *    `data-owner="<extension id>"`.
 *  - When another extension already owns the footer and the element exists,
 *    this extension yields and does nothing.
 *  - When nobody owns it yet, this extension declares itself the owner.
 *  - The footer is never inserted twice: the DOM is checked again right before
 *    insertion.
 *  - The year comes from the same-origin HEAD response `Date` header; when that
 *    fails, the browser's local year is used.
 */

export const FOOTER_OWNER_KEY = '__yuushiLabsFooterOwner';
export const FOOTER_OWNER_ID = 'self-serve';
export const FOOTER_SELECTOR = '[data-yuushi-labs-footer="1"]';
export const FOOTER_CLASS = 'yuushi-labs-footer text-center text-muted-foreground text-xs mt-1';

export const FOOTER_BASE_YEAR = 2026;

const SERVER_YEAR_TIMEOUT_MS = 3000;

export interface FooterElementLike {
    textContent: string | null;
    className: string;
    setAttribute(name: string, value: string): void;
    insertAdjacentElement(position: 'afterend', element: FooterElementLike): unknown;
}

export interface FooterDocumentLike {
    querySelector(selector: string, ...rest: never[]): unknown;
    querySelectorAll(selector: string): ArrayLike<FooterElementLike>;
    createElement(tagName: string): FooterElementLike;
}

export interface FooterWindowLike {
    __yuushiLabsFooterOwner?: string;
}

export interface FooterPlan {
    /** Whether this extension should insert the footer on this attempt. */
    insert: boolean;
    /** Whether this extension should declare itself the owner. */
    claim: boolean;
}

/**
 * "Yuushi-Labs 2026" up to 2026, "Yuushi-Labs 2026-<year>" from 2027 on.
 */
export function footerText(year: number | null | undefined): string {
    if (typeof year !== 'number' || !Number.isFinite(year) || year <= FOOTER_BASE_YEAR) {
        return `Yuushi-Labs ${FOOTER_BASE_YEAR}`;
    }
    return `Yuushi-Labs ${FOOTER_BASE_YEAR}-${Math.trunc(year)}`;
}

/**
 * The year in an HTTP `Date` header (UTC, which is the server's clock), or null
 * when the header is missing or unreadable.
 */
export function parseServerYear(dateHeader: string | null | undefined): number | null {
    if (typeof dateHeader !== 'string' || dateHeader.trim() === '') {
        return null;
    }
    const timestamp = Date.parse(dateHeader);
    if (Number.isNaN(timestamp)) {
        return null;
    }
    return new Date(timestamp).getUTCFullYear();
}

/**
 * Use the server year when known, otherwise fall back to the browser's year.
 */
export function resolveFooterYear(serverYear: number | null, localYear: number = new Date().getFullYear()): number {
    return serverYear ?? localYear;
}

export type FooterFetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'headers'>>;

/**
 * Ask the same origin with HEAD and read the server year from the `Date`
 * response header. Any failure (network, timeout, missing header) returns null.
 */
export async function fetchServerYear(fetcher: FooterFetcher = fetch, origin?: string): Promise<number | null> {
    try {
        const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
        if (base === '') {
            return null;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), SERVER_YEAR_TIMEOUT_MS);
        try {
            const response = await fetcher(`${base}/`, {
                method: 'HEAD',
                credentials: 'same-origin',
                cache: 'no-store',
                signal: controller.signal,
            });
            return parseServerYear(response.headers.get('Date'));
        } finally {
            clearTimeout(timer);
        }
    } catch {
        return null;
    }
}

/**
 * Decide what this extension may do given who owns the footer and whether the
 * footer element is already in the page.
 *
 * Rule 1: another extension owns it and the element exists -> yield.
 * Rule 2: nobody owns it -> claim it.
 * Rule 3: the element already exists -> never insert a second one.
 */
export function planFooterInsertion(owner: string | null | undefined, footerExists: boolean): FooterPlan {
    if (footerExists) {
        return { insert: false, claim: false };
    }
    if (owner === null || owner === undefined || owner === '') {
        return { insert: true, claim: true };
    }
    return { insert: true, claim: false };
}

/**
 * The Pterodactyl copyright line is a <p> containing "© 2015 - <year>" and the
 * name Pterodactyl (authenticated pages and the sign-in card alike).
 */
export function findCopyrightAnchor(doc: Pick<FooterDocumentLike, 'querySelectorAll'>): FooterElementLike | null {
    const paragraphs = doc.querySelectorAll('p');
    for (let index = 0; index < paragraphs.length; index += 1) {
        const element = paragraphs[index];
        const text = (element.textContent ?? '').replace(/\u00a0/g, ' ');
        if (!/©\s*2015\s*[-–—]\s*\d{4}/.test(text)) {
            continue;
        }
        if (!/Pterodactyl/i.test(text)) {
            continue;
        }
        return element;
    }
    return null;
}

/**
 * Insert the footer directly below the Pterodactyl copyright line when the
 * protocol allows it. Returns true only when a footer was inserted now.
 */
export function ensureYuushiLabsFooter(doc: FooterDocumentLike, win: FooterWindowLike, year: number | null | undefined): boolean {
    const plan = planFooterInsertion(win.__yuushiLabsFooterOwner, doc.querySelector(FOOTER_SELECTOR) !== null);
    if (!plan.insert) {
        return false;
    }

    const anchor = findCopyrightAnchor(doc);
    if (anchor === null) {
        return false;
    }

    if (plan.claim) {
        win.__yuushiLabsFooterOwner = FOOTER_OWNER_ID;
    }

    // Check once more right before inserting so two extensions cannot both add one.
    if (doc.querySelector(FOOTER_SELECTOR) !== null) {
        return false;
    }

    const footer = doc.createElement('p');
    footer.className = FOOTER_CLASS;
    footer.textContent = footerText(year);
    footer.setAttribute('data-yuushi-labs-footer', '1');
    footer.setAttribute('data-owner', FOOTER_OWNER_ID);
    anchor.insertAdjacentElement('afterend', footer);
    return true;
}

export interface InstallFooterOptions {
    doc?: Document;
    win?: (Window & FooterWindowLike) | FooterWindowLike;
    getYear?: () => Promise<number | null>;
}

const installedDocuments = new WeakSet<object>();

/**
 * Watch the document for the Pterodactyl copyright line (SPA route changes
 * replace it) and keep exactly one footer line below it. Safe to call from the
 * extension setup on every page, including the sign-in page.
 */
export function installYuushiLabsFooter(options: InstallFooterOptions = {}): (() => void) | undefined {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
        return undefined;
    }

    const doc = options.doc ?? document;
    const win = (options.win ?? window) as Window & FooterWindowLike;
    if (installedDocuments.has(doc)) {
        return undefined;
    }
    installedDocuments.add(doc);

    let yearPromise: Promise<number | null> | null = null;
    const loadYear = (): Promise<number | null> => {
        if (yearPromise === null) {
            yearPromise = options.getYear ? options.getYear() : fetchServerYear();
        }
        return yearPromise;
    };

    let running = false;
    const attempt = async (): Promise<void> => {
        if (running) {
            return;
        }
        const docLike = doc as unknown as FooterDocumentLike;
        if (doc.querySelector(FOOTER_SELECTOR) !== null) {
            return;
        }
        if (findCopyrightAnchor(docLike) === null) {
            return;
        }

        // Take charge as soon as the copyright line exists and nobody owns the footer.
        if (!win.__yuushiLabsFooterOwner) {
            win.__yuushiLabsFooterOwner = FOOTER_OWNER_ID;
        }

        running = true;
        try {
            const serverYear = await loadYear();
            ensureYuushiLabsFooter(docLike, win, resolveFooterYear(serverYear, new Date().getFullYear()));
        } catch {
            // The footer must never break the panel.
        } finally {
            running = false;
        }
    };

    const schedule = (): void => {
        void attempt();
    };

    const observer = new MutationObserver(schedule);
    if (doc.documentElement) {
        observer.observe(doc.documentElement, { childList: true, subtree: true });
    }
    if (doc.readyState === 'loading') {
        doc.addEventListener('DOMContentLoaded', schedule, { once: true });
    }
    schedule();

    return () => {
        observer.disconnect();
        installedDocuments.delete(doc);
    };
}
