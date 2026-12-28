/* Small helpers shared by the shop and the dashboard */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// iPhones and iPads ignore the page's own no-zoom setting, so the pinch is turned down here. A Mac's trackpad can still zoom.
if (navigator.maxTouchPoints > 0) document.addEventListener('gesturestart', e => e.preventDefault());

/** el('p', { class: 'price' }, 'GH₵ 5'). Text is always inserted as text, never as HTML. */
export function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (value === undefined || value === null || value === false) continue;
        if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
        else if (key === 'value') node.value = value;
        else node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
    return node;
}

const ICONS = {
    bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4',
    close: 'M6 6l12 12M18 6 6 18',
    left: 'm14.5 5.5-6.5 6.5 6.5 6.5',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
    products: 'M10 3h4v4h-4zM10 7c0 2-3 2.5-3 5.5V19a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-6.5C17 9.5 14 9 14 7M7 14h10',
    messages: 'M4 5h16v11H10l-4 4v-4H4z',
    promos: 'M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01',
    staff: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c.5-4 2.8-6 6-6s5.5 2 6 6M16 4.5a3.5 3.5 0 0 1 0 6M17.5 14.5c2 .8 3.2 2.6 3.5 5.5',
    customers: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    out: 'M14 4h5v16h-5M4 12h11M11 8l4 4-4 4',
    menu: 'M4 7h16M4 12h16M4 17h16',
    search: 'M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM16 16l4.5 4.5',
    plus: 'M12 5v14M5 12h14',
    download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14',
};
export function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
    svg.firstChild.setAttribute('d', ICONS[name]);
    return svg;
}
export const closeButton = dialog => el('button', { class: 'round', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('close'));

export const money = pesewas => `GH₵ ${(pesewas / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const day = value => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

let deskKey;
/** The dashboard's key, sent with every request from then on. */
export const useDeskKey = key => { deskKey = key; };

/** `file: true` gives back a download as { blob, name } instead of reading JSON. */
export async function api(path, { method = 'GET', body, file = false } = {}) {
    let res, data;
    try {
        res = await fetch(`api/${path}`, { method, headers: { ...(method !== 'GET' && { 'Content-Type': 'application/json' }), ...(deskKey && { 'X-Desk-Key': deskKey }) }, body: body && JSON.stringify(body) });
        data = file && res.ok
            ? { blob: await res.blob(), name: res.headers.get('Content-Disposition').match(/filename="(.+)"/)[1] }
            : await res.json();
    } catch {
        throw Object.assign(new Error('We couldn’t reach the shop. Check your connection and try again.'), { status: res?.status ?? 0 });
    }
    if (!res.ok) throw Object.assign(new Error(data.error ?? 'Something went wrong. Please try again.'), { status: res.status });
    return data;
}

export const logo = () => el('img', { class: 'form-logo', src: 'assets/images/logo.webp', alt: 'Didi Good’s Essentials', width: 720, height: 608 });

export function field(label, props = {}, hint) {
    const { rows, options, ...rest } = props;
    const input = options
        ? el('select', rest, options.map(([value, name]) => el('option', { value }, name)))
        : el(rows ? 'textarea' : 'input', rows ? { rows, ...rest } : { type: 'text', ...rest });
    if (options && props.value !== undefined) input.value = props.value;
    return el('label', { class: 'field' }, el('span', {}, label), input, hint && el('small', {}, hint));
}

/**
 * A form that shows its own errors and locks its button while it works.
 * submit receives the named values; whatever it throws is shown above the button.
 */
export function form({ class: name = '', action, submit, children }) {
    const error = el('p', { class: 'form-error', role: 'alert' });
    const button = el('button', { class: 'btn', type: 'submit' }, action);
    const node = el('form', {
        class: `form ${name}`,
        async onsubmit(event) {
            event.preventDefault();
            if (button.disabled) return;
            error.textContent = '';
            button.disabled = true;
            try {
                await submit(Object.fromEntries(new FormData(node)), node);
            } catch (err) {
                error.textContent = err.message;
            }
            button.disabled = false;
        },
    }, children, error, button);
    return node;
}

export function passwordForm({ current, done, intro, least = 8 }) {
    return form({
        action: 'Save new password',
        children: [
            intro && el('p', {}, intro),
            !current && field('Current password', { name: 'current', type: 'password', autocomplete: 'current-password', required: true }),
            field('New password', { name: 'password', type: 'password', autocomplete: 'new-password', minlength: least, required: true }, `${least} characters or more, not an easy one to guess`),
        ],
        submit: async values => done((await api('account', { method: 'PATCH', body: { current, ...values } })).user),
    });
}

export function openDialog(dialog) {
    if (dialog.open) return;
    dialog.showModal();
    if (dialog.dataset.wired) return;
    dialog.dataset.wired = 'yes';
    // A press that starts and ends outside the box closes it
    const outside = e => {
        const box = dialog.getBoundingClientRect();
        return e.target === dialog && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom);
    };
    let pressed = false;
    dialog.addEventListener('pointerdown', e => { pressed = outside(e); });
    dialog.addEventListener('click', e => { if (pressed && outside(e)) dialog.close(); });
}
