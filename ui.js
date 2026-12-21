/* Small helpers shared by the shop and the dashboard */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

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

export const money = pesewas => `GH₵ ${(pesewas / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const day = value => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export async function api(path, { method = 'GET', body } = {}) {
    let res, data;
    try {
        res = await fetch(`api/${path}`, { method, headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
        data = await res.json();
    } catch {
        throw Object.assign(new Error('We couldn’t reach the shop. Check your connection and try again.'), { status: res?.status ?? 0 });
    }
    if (!res.ok) throw Object.assign(new Error(data.error ?? 'Something went wrong. Please try again.'), { status: res.status });
    return data;
}

export const logo = (light = false) => el('img', { class: 'form-logo', src: `assets/images/logo${light ? '-light' : ''}.svg`, alt: 'Didi Good Essentials', width: 214, height: 64 });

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

export function passwordForm({ current, done, intro }) {
    return form({
        action: 'Save new password',
        children: [
            intro && el('p', {}, intro),
            !current && field('Current password', { name: 'current', type: 'password', autocomplete: 'current-password', required: true }),
            field('New password', { name: 'password', type: 'password', autocomplete: 'new-password', minlength: 8, required: true }, '8 characters or more'),
        ],
        submit: async values => done((await api('account', { method: 'PATCH', body: { current, ...values } })).user),
    });
}

export function openDialog(dialog) {
    if (dialog.open) return;
    dialog.showModal();
    if (dialog.dataset.wired) return;
    dialog.dataset.wired = 'yes';
    // A press that starts and ends on the backdrop closes it
    let pressed = null;
    dialog.addEventListener('pointerdown', e => { pressed = e.target; });
    dialog.addEventListener('click', e => { if (e.target === dialog && pressed === dialog) dialog.close(); });
}
