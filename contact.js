// Contact page: a mail form that POSTs JSON to `contact.endpoint` from
// site-config.json (a Formspree-style relay). When no endpoint is configured,
// it falls back to opening the visitor's mail app with a pre-filled message to
// `contact.email` from the same file. home-config.json supplies the intro text
// and the photo beside the form.
//
// Ported from abe_website/contact.js on 2026-12-02 without the subject /
// purchase-a-piece mode.
(function () {
    const state = {
        endpoint: '',
        toEmail: ''
    };

    const el = id => document.getElementById(id);

    async function fetchJson(path) {
        const response = await fetch(path);
        if (!response.ok) throw new Error(`${path}: ${response.status}`);
        return response.json();
    }

    async function init() {
        const [site, home] = await Promise.all([
            fetchJson('site-config.json').catch(() => ({})),
            fetchJson('home-config.json').catch(() => ({}))
        ]);

        state.endpoint = (site.contact && site.contact.endpoint) || '';
        state.toEmail = (site.contact && site.contact.email) || '';

        renderIntro(home);
        el('contact-form').addEventListener('submit', handleSubmit);
    }

    function renderIntro(home) {
        const intro = el('contact-intro');
        if (intro) {
            intro.textContent = home.contactIntro || '';
            intro.style.display = home.contactIntro ? '' : 'none';
        }

        const figure = el('contact-photo');
        if (figure && home.contactImage) {
            figure.querySelector('img').src = home.contactImage;
            figure.style.display = '';
        }
    }

    function setStatus(message, type) {
        const status = el('contact-status');
        status.textContent = message;
        status.className = `contact-status ${type || ''}`.trim();
    }

    function collect() {
        const firstName = el('contact-first-name').value.trim();
        const lastName = el('contact-last-name').value.trim();
        return {
            firstName: firstName,
            lastName: lastName,
            name: `${firstName} ${lastName}`.trim(),
            email: el('contact-email').value.trim(),
            phone: el('contact-phone').value.trim(),
            message: el('contact-message').value.trim(),
            _gotcha: el('contact-company').value
        };
    }

    // Returns the first problem found and the field to focus, or null when valid.
    function validate(data) {
        if (!data.firstName) return { message: 'Please enter your first name.', field: 'contact-first-name' };
        if (!data.lastName) return { message: 'Please enter your last name.', field: 'contact-last-name' };
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return { message: 'Please enter a valid email address.', field: 'contact-email' };
        if (data.phone && !/^[+\d][\d\s().-]{5,}$/.test(data.phone)) return { message: 'Please enter a valid phone number or leave it blank.', field: 'contact-phone' };
        if (!data.message) return { message: 'Please write a message.', field: 'contact-message' };
        return null;
    }

    function emailSubject(data) {
        return `Message from ${data.name} via adammcavoy.com`;
    }

    function emailBody(data) {
        const lines = [`Name: ${data.name}`, `Email: ${data.email}`];
        if (data.phone) lines.push(`Phone: ${data.phone}`);
        lines.push('', data.message);
        return lines.join('\n');
    }

    async function handleSubmit(e) {
        e.preventDefault();

        const data = collect();
        const problem = validate(data);
        if (problem) {
            setStatus(problem.message, 'error');
            const field = el(problem.field);
            if (field) field.focus();
            return;
        }

        if (data._gotcha) {
            // Honeypot filled: pretend success, send nothing.
            setStatus('Thanks, your message has been sent.', 'success');
            return;
        }

        const button = el('contact-submit');

        if (!state.endpoint) {
            // No relay configured: hand off to the visitor's mail app.
            const href = `mailto:${encodeURIComponent(state.toEmail)}?subject=${encodeURIComponent(emailSubject(data))}&body=${encodeURIComponent(emailBody(data))}`;
            window.location.href = href;
            setStatus('Opening your email app with the message filled in…', 'success');
            return;
        }

        button.disabled = true;
        setStatus('Sending…', '');

        try {
            const payload = {
                ...data,
                _subject: emailSubject(data),
                _replyto: data.email,
                summary: emailBody(data)
            };
            delete payload._gotcha;
            if (!payload.phone) delete payload.phone;

            const response = await fetch(state.endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                const info = await response.json().catch(() => ({}));
                throw new Error(info.error || (info.errors && info.errors.map(x => x.message).join(', ')) || `Send failed (${response.status})`);
            }

            setStatus('Thanks, your message has been sent.', 'success');
            el('contact-form').reset();
        } catch (error) {
            console.error('Contact send failed:', error);
            const fallback = state.toEmail ? ` You can email ${state.toEmail} directly.` : '';
            setStatus(`Sorry, the message could not be sent (${error.message}).${fallback}`, 'error');
        } finally {
            button.disabled = false;
        }
    }

    document.addEventListener('DOMContentLoaded', () => { init().catch(err => console.error(err)); });
})();
