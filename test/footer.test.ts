import test from 'node:test';
import assert from 'node:assert/strict';
import {
    FOOTER_OWNER_ID,
    ensureYuushiLabsFooter,
    fetchServerYear,
    findCopyrightAnchor,
    footerText,
    parseServerYear,
    planFooterInsertion,
    resolveFooterYear,
    type FooterDocumentLike,
    type FooterElementLike,
    type FooterWindowLike,
} from '../src/client/lib/footer.ts';

class FakeElement implements FooterElementLike {
    textContent: string | null;
    className = '';
    readonly attributes = new Map<string, string>();
    readonly insertedAfter: FakeElement[] = [];
    doc: FakeDocument | null = null;

    constructor(text: string | null = null) {
        this.textContent = text;
    }

    setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }

    insertAdjacentElement(_position: 'afterend', element: FooterElementLike): FooterElementLike {
        const inserted = element as FakeElement;
        this.insertedAfter.push(inserted);
        if (inserted.attributes.get('data-yuushi-labs-footer') === '1') {
            this.doc?.registerFooter(inserted);
        }
        return inserted;
    }
}

class FakeDocument implements FooterDocumentLike {
    footer: FakeElement | null = null;
    readonly created: FakeElement[] = [];
    readonly paragraphs: FakeElement[];

    constructor(paragraphs: FakeElement[]) {
        this.paragraphs = paragraphs;
        for (const paragraph of paragraphs) {
            paragraph.doc = this;
        }
    }

    registerFooter(element: FakeElement): void {
        this.footer = element;
    }

    querySelector(selector: string): unknown {
        return selector === '[data-yuushi-labs-footer="1"]' ? this.footer : null;
    }

    querySelectorAll(selector: string): FooterElementLike[] {
        return selector === 'p' ? this.paragraphs : [];
    }

    createElement(_tagName: string): FooterElementLike {
        const element = new FakeElement();
        element.doc = this;
        this.created.push(element);
        return element;
    }
}

function panelPage(copyright = 'Pterodactyl® © 2015 - 2026'): FakeDocument {
    return new FakeDocument([new FakeElement('Dashboard'), new FakeElement(copyright)]);
}

test('footer text is "Yuushi-Labs 2026" through 2026 and "Yuushi-Labs 2026-<year>" from 2027', () => {
    assert.equal(footerText(2026), 'Yuushi-Labs 2026');
    assert.equal(footerText(2025), 'Yuushi-Labs 2026');
    assert.equal(footerText(2027), 'Yuushi-Labs 2026-2027');
    assert.equal(footerText(2030), 'Yuushi-Labs 2026-2030');
    assert.equal(footerText(null), 'Yuushi-Labs 2026');
    assert.equal(footerText(undefined), 'Yuushi-Labs 2026');
});

test('the server year is read from the HTTP Date header and falls back to the local year', () => {
    assert.equal(parseServerYear('Sat, 26 Dec 2026 02:51:05 GMT'), 2026);
    assert.equal(parseServerYear('Fri, 01 Jan 2027 00:00:00 GMT'), 2027);
    assert.equal(parseServerYear('not a date'), null);
    assert.equal(parseServerYear(null), null);
    assert.equal(resolveFooterYear(2027, 2026), 2027);
    assert.equal(resolveFooterYear(null, 2027), 2027);
});

test('fetchServerYear sends a same-origin HEAD request and reads its Date header', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchYear = await fetchServerYear(async (url, init) => {
        calls.push({ url, init });
        return new Response(null, { status: 200, headers: { Date: 'Fri, 01 Jan 2027 00:00:00 GMT' } });
    }, 'https://panel.example');

    assert.equal(fetchYear, 2027);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://panel.example/');
    assert.equal(calls[0].init?.method, 'HEAD');
    assert.equal(calls[0].init?.credentials, 'same-origin');

    const failed = await fetchServerYear(async () => {
        throw new Error('offline');
    }, 'https://panel.example');
    assert.equal(failed, null);
});

test('planFooterInsertion claims an unowned footer and yields to another owner', () => {
    assert.deepEqual(planFooterInsertion(undefined, false), { insert: true, claim: true });
    assert.deepEqual(planFooterInsertion('', false), { insert: true, claim: true });
    assert.deepEqual(planFooterInsertion(FOOTER_OWNER_ID, false), { insert: true, claim: false });
    // Another extension already owns the footer and the element exists → yield.
    assert.deepEqual(planFooterInsertion('pterodactyl-ja', true), { insert: false, claim: false });
    assert.deepEqual(planFooterInsertion(FOOTER_OWNER_ID, true), { insert: false, claim: false });
});

test('findCopyrightAnchor finds the panel copyright line on signed-in and sign-in pages', () => {
    const signedIn = new FakeDocument([new FakeElement('Pterodactyl®\u00a0© 2015 - 2026')]);
    const signIn = new FakeDocument([new FakeElement('© 2015 - 2026 Pterodactyl Software')]);
    const unrelated = new FakeDocument([new FakeElement('© 2015 - 2026 Somebody Else')]);

    assert.equal(findCopyrightAnchor(signedIn), signedIn.paragraphs[0]);
    assert.equal(findCopyrightAnchor(signIn), signIn.paragraphs[0]);
    assert.equal(findCopyrightAnchor(unrelated), null);
});

test('ensureYuushiLabsFooter inserts "Yuushi-Labs 2026" below the copyright line and claims ownership', () => {
    const doc = panelPage();
    const win: FooterWindowLike = {};

    assert.equal(ensureYuushiLabsFooter(doc, win, 2026), true);
    assert.equal(win.__yuushiLabsFooterOwner, FOOTER_OWNER_ID);

    const inserted = doc.paragraphs[1].insertedAfter;
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].textContent, 'Yuushi-Labs 2026');
    assert.equal(inserted[0].attributes.get('data-yuushi-labs-footer'), '1');
    assert.equal(inserted[0].attributes.get('data-owner'), FOOTER_OWNER_ID);
    assert.match(inserted[0].className, /text-center/);
    assert.match(inserted[0].className, /text-muted-foreground/);
    assert.match(inserted[0].className, /text-xs/);
});

test('ensureYuushiLabsFooter shows "Yuushi-Labs 2026-2027" when the server year is 2027', () => {
    const doc = panelPage('© 2015 - 2027 Pterodactyl Software');
    const win: FooterWindowLike = {};

    assert.equal(ensureYuushiLabsFooter(doc, win, resolveFooterYear(2027, 2026)), true);
    assert.equal(doc.footer?.textContent, 'Yuushi-Labs 2026-2027');
});

test('the footer is never inserted twice on the same page', () => {
    const doc = panelPage();
    const win: FooterWindowLike = {};

    assert.equal(ensureYuushiLabsFooter(doc, win, 2026), true);
    // Even a second call (e.g. another observer fire or rerender) must not add another line.
    assert.equal(ensureYuushiLabsFooter(doc, win, 2026), false);
    assert.equal(ensureYuushiLabsFooter(doc, { __yuushiLabsFooterOwner: 'pterodactyl-ja' }, 2026), false);
    assert.equal(doc.paragraphs[1].insertedAfter.length, 1);
    assert.equal(doc.created.length, 1);
});

test('another extension that already owns the footer is left in charge', () => {
    const doc = panelPage();
    const existing = new FakeElement('Yuushi-Labs 2026');
    existing.setAttribute('data-yuushi-labs-footer', '1');
    existing.setAttribute('data-owner', 'pterodactyl-ja');
    doc.registerFooter(existing);
    const win: FooterWindowLike = { __yuushiLabsFooterOwner: 'pterodactyl-ja' };

    assert.equal(ensureYuushiLabsFooter(doc, win, 2026), false);
    assert.equal(win.__yuushiLabsFooterOwner, 'pterodactyl-ja');
    assert.equal(doc.paragraphs[1].insertedAfter.length, 0);
    assert.equal(doc.created.length, 0);
});

test('nothing is inserted or claimed when the page has no Pterodactyl copyright line', () => {
    const doc = new FakeDocument([new FakeElement('Loading…')]);
    const win: FooterWindowLike = {};

    assert.equal(ensureYuushiLabsFooter(doc, win, 2026), false);
    assert.equal(win.__yuushiLabsFooterOwner, undefined);
    assert.equal(doc.footer, null);
});
